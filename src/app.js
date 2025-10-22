import express from "express";
import cors from "cors";
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { testConnection } from "./config/database.js";

// Đăng ký models trước khi sync
import "./models/index.js";

// Routes
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import activityRoutes from "./routes/activityRoutes.js";
import registrationRoutes from "./routes/registrationRoutes.js";

// Middlewares
import { authRequired } from "./middlewares/authRequired.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// --- Mount routes ---
// Auth KHÔNG cần bảo vệ
app.use("/api/auth", authRoutes);

// Users CẦN bảo vệ
if (userRoutes) {
    app.use("/api/users", authRequired, userRoutes);
}

// Activities: tuỳ nhu cầu, tạm thời public GET, còn POST/PUT/DELETE đã bảo vệ trong router/controller thì tốt.
// Nếu muốn khóa hết, thay bằng: app.use("/api/activities", authRequired, activityRoutes);
app.use("/api/activities", activityRoutes);

// Mount các route đăng ký/điểm danh dưới prefix /api
// Các path bên trong đã bắt đầu bằng /activities/... và /me/...
app.use("/api", registrationRoutes);

// Static test pages
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) => {
    res.redirect("/register.html");
});

// --- Khởi động an toàn: kiểm tra DB trước khi listen ---
const start = async () => {
    try {
        await testConnection(); // authenticate + sync (nếu bạn làm trong hàm này)
        app.listen(PORT, () => {
            console.log(`🚀 Server chạy tại http://localhost:${PORT}`);
        });
    } catch (err) {
        console.error("❌ Khởi động thất bại do DB:", err?.message || err);
        process.exit(1); // tránh mở cổng khi DB/sync lỗi
    }
};

start();
