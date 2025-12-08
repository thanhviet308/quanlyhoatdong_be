// controllers/authController.js
import { register as repoRegister, login as repoLogin, getMe as repoGetMe } from "../repositories/authRepository.js";

export const authController = {
    // POST /api/auth/register
    async register(req, res) {
        try {
            const data = await repoRegister(req.body || {});
            return res.status(201).json(data);
        } catch (e) {
            console.error("register error:", e);
            const code = e?.status || 500;
            res.status(code).json({ message: e?.message || "Lỗi server khi đăng ký" });
        }
    },

    // POST /api/auth/login
    async login(req, res) {
        try {
            const data = await repoLogin(req.body || {});
            return res.json(data);
        } catch (e) {
            console.error("login error:", e);
            const code = e?.status || 500;
            res.status(code).json({ message: e?.message || "Lỗi server khi đăng nhập" });
        }
    },

    // GET /api/auth/me  (Authorization: Bearer <token>)
    async me(req, res) {
        try {
            const id = req.user?.id;            // dùng id từ middleware
            if (!id) return res.status(401).json({ message: "Unauthenticated" });
            const user = await repoGetMe({ userId: id });
            if (!user) return res.status(404).json({ message: "Không tìm thấy user" });
            return res.json(user);
        } catch (e) {
            console.error("me error:", e);
            return res.status(500).json({ message: "Lỗi server khi lấy thông tin user" });
        }
    },
};
