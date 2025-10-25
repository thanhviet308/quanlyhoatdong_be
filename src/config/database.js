import { Sequelize } from "sequelize";
import "dotenv/config";

// Khởi tạo Sequelize cho Postgres
export const sequelize = new Sequelize(
    process.env.PGDATABASE,
    process.env.PGUSER,
    process.env.PGPASSWORD,
    {
        host: process.env.PGHOST || "localhost",
        port: Number(process.env.PGPORT || 5432),
        dialect: "postgres",
        logging: false,
        // Nếu dùng Render/Azure/Heroku với SSL, bật cấu hình này (tùy môi trường):
        // dialectOptions: { ssl: { require: true, rejectUnauthorized: false } },
    }
);

// Kết nối + sync schema (DB mới tạo chỉ cần vậy là đủ)
export async function testConnection() {
    try {
        await sequelize.authenticate();
        console.log("PostgreSQL connected");

        // Tạo bảng theo models. Không dùng alter tự động để tránh SQL khác biệt giữa các bản PG
        await sequelize.sync();
        // Bổ sung cột mới nếu thiếu (an toàn idempotent)
        try {
            await sequelize.query("ALTER TABLE activities ADD COLUMN IF NOT EXISTS location VARCHAR(255);");
        } catch (e) {
            console.warn("Ensure column 'location' warning:", e?.message || e);
        }
        console.log("Synced models with database");
    } catch (err) {
        console.error("DB connect failed:", err.message || err);
        throw err; // để app.js dừng server khi lỗi
    }
}
