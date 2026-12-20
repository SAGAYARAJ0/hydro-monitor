import "dotenv/config";
import { prisma } from "../src/utils/prisma.js";

async function main() {
  const now = new Date();

  const node1Sensors = {
    water_temperature: 22.4,
    air_temperature: 25.8,
    air_humidity: 66.5,
    water_level: 78.0,
    water_ec: 1.85,
    water_ph: 6.05,
    power_battery: 12.6,
    air_pressure: 1013.2,
    light_intensity: 54.0,
  };

  const node2Sensors = {
    water_temperature: 23.1,
    air_temperature: 26.4,
    air_humidity: 58.0,
    water_level: 64.5,
    water_ec: 1.62,
    water_ph: 5.9,
    power_battery: 12.2,
    air_pressure: 1012.8,
    light_intensity: 46.5,
  };

  await prisma.device.upsert({
    where: { device_id: "HydroNode_01" },
    create: {
      device_id: "HydroNode_01",
      name: "Main DWC Reservoir",
      location: "Greenhouse Bay A",
      firmware_version: "v2.4.1",
      status: "ACTIVE",
      last_seen: now,
      last_power: { power_battery: 12.6, power_solar: 18.4 },
      last_status: {
        state: "ACTIVE",
        wifi: "connected",
        mqtt: "connected",
        pump: "OFF",
        uptime: 43200000,
        errors: 1,
        heap: 164200,
        firmware: "v2.4.1",
        sensors: node1Sensors,
      },
    },
    update: {
      name: "Main DWC Reservoir",
      location: "Greenhouse Bay A",
      firmware_version: "v2.4.1",
      status: "ACTIVE",
      last_seen: now,
      last_power: { power_battery: 12.6, power_solar: 18.4 },
      last_status: {
        state: "ACTIVE",
        wifi: "connected",
        mqtt: "connected",
        pump: "OFF",
        uptime: 43200000,
        errors: 1,
        heap: 164200,
        firmware: "v2.4.1",
        sensors: node1Sensors,
      },
    },
  });

  await prisma.device.upsert({
    where: { device_id: "HydroNode_02" },
    create: {
      device_id: "HydroNode_02",
      name: "NFT Propagation Rack",
      location: "Greenhouse Bay B",
      firmware_version: "v2.4.0",
      status: "MAINTENANCE",
      last_seen: new Date(now.getTime() - 10 * 60 * 1000),
      last_power: { power_battery: 12.2, power_solar: 16.9 },
      last_status: {
        state: "MAINTENANCE",
        wifi: "connected",
        mqtt: "connected",
        pump: "ON",
        uptime: 18500000,
        errors: 0,
        heap: 158400,
        firmware: "v2.4.0",
        sensors: node2Sensors,
      },
    },
    update: {
      name: "NFT Propagation Rack",
      location: "Greenhouse Bay B",
      firmware_version: "v2.4.0",
      status: "MAINTENANCE",
      last_seen: new Date(now.getTime() - 10 * 60 * 1000),
      last_power: { power_battery: 12.2, power_solar: 16.9 },
      last_status: {
        state: "MAINTENANCE",
        wifi: "connected",
        mqtt: "connected",
        pump: "ON",
        uptime: 18500000,
        errors: 0,
        heap: 158400,
        firmware: "v2.4.0",
        sensors: node2Sensors,
      },
    },
  });

  await prisma.systemConfig.upsert({
    where: { device_name: "__global__" },
    create: {
      device_name: "__global__",
      sensorReadInterval: 30000,
      mqttPublishInterval: 30000,
      phTargetMin: 5.5,
      phTargetMax: 6.5,
      ecTargetMin: 1.2,
      ecTargetMax: 2.4,
      pumpMinOnTime: 5000,
      pumpMaxOnTime: 300000,
      pumpCooldownTime: 120000,
      tankType: "rectangular",
      tankDimA: 60,
      tankDimB: 40,
      tankFullH: 30,
      tankEmptyD: 35,
    },
    update: {},
  });

  const existingLogs = await prisma.actuationLog.count();
  if (existingLogs === 0) {
    const dev1 = await prisma.device.findUnique({ where: { device_id: "HydroNode_01" } });
    if (dev1) {
      await prisma.actuationLog.createMany({
        data: [
          {
            deviceId: dev1.id,
            action: "pump",
            payload: JSON.stringify({ deviceId: "HydroNode_01", action: "on", duration: 15000 }),
          },
          {
            deviceId: dev1.id,
            action: "pump",
            payload: JSON.stringify({ deviceId: "HydroNode_01", action: "off" }),
          },
        ],
      });
    }
  }

  const existingAlerts = await prisma.systemAlert.count({ where: { resolved: false } });
  if (existingAlerts === 0) {
    await prisma.systemAlert.create({
      data: {
        device_id: "HydroNode_01",
        type: "diagnostic",
        message: "Demo mode active: showing seeded MySQL telemetry snapshot (no physical ESP32 connected).",
        resolved: false,
      },
    });
  }

  console.log("Demo data seeded into MySQL successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

