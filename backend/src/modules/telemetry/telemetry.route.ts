import { FastifyInstance } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { getDeviceStatus } from "../../services/device-status.service.js";
import { queryTelemetry, queryLatestTelemetry } from "../../services/influx-query.service.js";
import { telemetryCache } from "../../utils/cache.js";
import { prisma } from "../../utils/prisma.js";

const RANGE_HOURS: Record<string, number> = {
  "1h": 1,
  "6h": 6,
  "12h": 12,
  "24h": 24,
  "3d": 72,
  "7d": 168,
};

function buildDemoHistory(
  baseSensors: Record<string, number>,
  range: string,
  sensorFilter?: string,
  limit = 200,
  fromIso?: string,
  toIso?: string
) {
  const startMs = fromIso ? Date.parse(fromIso) : NaN;
  const endMs = toIso ? Date.parse(toIso) : NaN;
  const hasCustomWindow = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;

  const hours = RANGE_HOURS[range] ?? 24;
  const endTime = hasCustomWindow ? endMs : Date.now();
  const spanMs = hasCustomWindow ? endMs - startMs : hours * 3600 * 1000;

  const entries = Object.entries(baseSensors).filter(([k, v]) => {
    if (typeof v !== "number") return false;
    return !sensorFilter || k === sensorFilter;
  });

  const maxPointsPerSeries = Math.max(8, Math.floor(limit / Math.max(1, entries.length)));
  const pointCount = Math.min(36, maxPointsPerSeries);
  const stepMs = spanMs / Math.max(1, pointCount - 1);

  const points: Array<{ timestamp: string; sensor: string; value: number }> = [];
  for (let i = 0; i < pointCount; i++) {
    const ts = new Date(endTime - (pointCount - 1 - i) * stepMs).toISOString();
    const phase = i * 0.45 + (hasCustomWindow ? startMs / 100000 : 0);
    for (const [sensor, base] of entries) {
      const swing = Math.max(0.15, Math.abs(base) * 0.06);
      const wave = Math.sin(phase + sensor.length) * swing + Math.cos(phase * 0.5 + i) * (swing * 0.35);
      const val = Number(Math.max(0, base + wave).toFixed(2));
      points.push({ timestamp: ts, sensor, value: val });
    }
  }
  return points.slice(0, limit);
}

export async function telemetryRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // List all devices
  app.get("/api/devices", async (request, reply) => {
    try {
      const devices = await prisma.device.findMany({
        orderBy: { last_seen: "desc" },
      });
      return devices;
    } catch (err) {
      app.log.error(`Failed to fetch devices: ${err}`);
      return reply.status(500).send({ error: "Failed to list devices" });
    }
  });

  // Device status and latest telemetry (Combined View)
  app.get("/api/devices/:deviceId", {
    schema: { params: z.object({ deviceId: z.string() }) },
  }, async (request, reply) => {
    try {
      const { deviceId } = request.params;
      const deviceStatus = await getDeviceStatus(deviceId);

      if (!deviceStatus) {
        return reply.status(404).send({ error: "Device not found" });
      }

      const ds: any = deviceStatus;
      const lastStatus = ds.last_status || null;
      const lastPower = ds.last_power || null;

      let latestTelemetry: Record<string, number> = {};
      try {
        latestTelemetry = await queryLatestTelemetry(deviceId);
      } catch (influxErr) {
        app.log.warn({ deviceId, err: String(influxErr) }, "InfluxDB unavailable, falling back to MySQL snapshot");
      }

      if (Object.keys(latestTelemetry).length === 0 && lastStatus?.sensors && typeof lastStatus.sensors === "object") {
        latestTelemetry = lastStatus.sensors;
      }

      return {
        ...deviceStatus,
        last_status: lastStatus,
        last_power: lastPower,
        pump: lastStatus?.pump ?? ds.pump ?? null,
        wifi: lastStatus?.wifi ?? ds.wifi ?? null,
        mqtt: lastStatus?.mqtt ?? ds.mqtt ?? null,
        uptime: lastStatus?.uptime ?? ds.uptime ?? null,
        errors: lastStatus?.errors ?? null,
        heap: lastStatus?.heap ?? null,
        telemetry: latestTelemetry,
      };
    } catch (err) {
      app.log.error(`Failed to fetch device info: ${err}`);
      return reply.status(500).send({ error: "Failed to fetch device information" });
    }
  });

  // Device Status Only
  app.get("/api/devices/:deviceId/status", {
    schema: { params: z.object({ deviceId: z.string() }) },
  }, async (request, reply) => {
    try {
      const { deviceId } = request.params;
      const deviceStatus = await getDeviceStatus(deviceId);

      if (!deviceStatus) {
        return reply.status(404).send({ error: "Device not found" });
      }

      const ds: any = deviceStatus;
      const lastStatus = ds.last_status || null;
      const lastPower = ds.last_power || null;

      return {
        ...deviceStatus,
        last_status: lastStatus,
        last_power: lastPower,
        pump: lastStatus?.pump ?? ds.pump ?? null,
        wifi: lastStatus?.wifi ?? ds.wifi ?? null,
        mqtt: lastStatus?.mqtt ?? ds.mqtt ?? null,
        uptime: lastStatus?.uptime ?? ds.uptime ?? null,
        errors: lastStatus?.errors ?? null,
        heap: lastStatus?.heap ?? null,
      };
    } catch (err) {
      app.log.error(`Failed to fetch device status: ${err}`);
      return reply.status(500).send({ error: "Failed to fetch device status" });
    }
  });

  // Telemetry history - Query InfluxDB using Flux
  app.get("/api/devices/:deviceId/telemetry", {
    schema: {
      params: z.object({ deviceId: z.string() }),
      querystring: z.object({
        range: z.string().optional(),
        sensor: z.string().optional(),
        limit: z.string().optional(),
        interval: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
    },
  }, async (request, reply) => {
    try {
      const { deviceId } = request.params;
      const { range: queryRange, sensor, limit: queryLimit, interval: queryInterval, from, to } = request.query;

      const allowedRanges = ['1h', '6h', '12h', '24h', '3d', '7d'];
      const range = allowedRanges.includes(queryRange || '') ? queryRange! : '24h';
      const limit = Math.min(Number(queryLimit) || 200, 500);
      const interval = queryInterval || '1m';

      const cacheKey = `${deviceId}_${range}_${sensor || 'all'}_${limit}_${interval}_${from || ''}_${to || ''}`;
      const cached = telemetryCache.get(cacheKey);

      if (cached) {
        app.log.debug(`Serving telemetry from cache for ${deviceId}`);
        return cached;
      }

      let data;
      try {
        data = await queryTelemetry(deviceId, range, sensor, limit, interval);
      } catch (influxErr) {
        app.log.warn({ deviceId, err: String(influxErr) }, "InfluxDB unavailable, serving demo telemetry from MySQL snapshot");
        const deviceStatus = await getDeviceStatus(deviceId);
        const sensors = (deviceStatus?.last_status as any)?.sensors;
        data = sensors && typeof sensors === "object"
          ? buildDemoHistory(sensors, range, sensor, limit, from, to)
          : [];
      }
      const response = {
        deviceId,
        range,
        sensor: sensor || 'all',
        interval,
        limit,
        count: data.length,
        data
      };

      telemetryCache.set(cacheKey, response);
      return response;

    } catch (err) {
      app.log.error(`Failed to fetch telemetry: ${err}`);
      return reply.status(500).send({ error: "Failed to fetch telemetry data" });
    }
  });

}
