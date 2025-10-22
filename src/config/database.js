import { Sequelize } from "sequelize";
import "dotenv/config";

export const sequelize = new Sequelize(
    process.env.PGDATABASE,
    process.env.PGUSER,
    process.env.PGPASSWORD,
    {
        host: process.env.PGHOST || "localhost",
        port: Number(process.env.PGPORT || 5432),
        dialect: "postgres",
        logging: false,
    }
);

export async function testConnection() {
    try {
        await sequelize.authenticate();
        console.log("✅ PostgreSQL connected");

        await sequelize.sync(); // tự tạo bảng nếu chưa có
        console.log("✅ Synced models with database");
    } catch (err) {
        console.error("❌ DB connect failed:", err.message || err);
    }
}
