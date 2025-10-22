// controllers/authController.js
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";
const JWT_EXPIRES = process.env.JWT_EXPIRES || "7d";

// Helper chuẩn hoá
const norm = {
    username: (u) => String(u || "").trim().toLowerCase(),
    name: (s) => String(s || "").trim(),
    email: (e) => String(e || "").trim().toLowerCase(),
};

// ✅ CHUẨN HOÁ: ký token luôn dùng { id, role, username }
function signToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role, username: user.username },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES }
    );
}

// ✅ Middleware: gắn req.user = { id, role, username }
export function requireAuth(req, res, next) {
    try {
        const auth = req.headers.authorization || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
        if (!token) return res.status(401).json({ message: "Thiếu token" });

        const payload = jwt.verify(token, JWT_SECRET);
        const id = payload?.id ?? payload?.uid; // hỗ trợ token cũ nếu lỡ dùng uid
        if (!id) return res.status(401).json({ message: "Token payload không hợp lệ" });

        req.user = { id, role: payload?.role ?? null, username: payload?.username ?? null };
        next();
    } catch (e) {
        const isExpired = e?.name === "TokenExpiredError";
        return res.status(401).json({ message: isExpired ? "Token hết hạn" : "Token không hợp lệ" });
    }
}

export const authController = {
    // POST /api/auth/register
    async register(req, res) {
        try {
            let { username, password, full_name, email } = req.body || {};
            username = norm.username(username);
            full_name = norm.name(full_name);
            email = norm.email(email);

            if (!username || !password || !full_name) {
                return res.status(400).json({ message: "Thiếu username/password/full_name" });
            }
            if (String(password).length < 6) {
                return res.status(400).json({ message: "Mật khẩu phải từ 6 ký tự" });
            }

            const exist = await User.findOne({ where: { username } });
            if (exist) return res.status(409).json({ message: "Username đã tồn tại" });

            const password_hash = await bcrypt.hash(String(password), 10);
            const user = await User.create({
                username, password_hash, full_name, email: email || null, role: "STUDENT",
            });

            return res.status(201).json({
                id: user.id, username: user.username, full_name: user.full_name, role: user.role,
            });
        } catch (e) {
            console.error("register error:", e);
            res.status(500).json({ message: "Lỗi server khi đăng ký" });
        }
    },

    // POST /api/auth/login
    async login(req, res) {
        try {
            let { username, password } = req.body || {};
            username = norm.username(username);
            if (!username || !password) {
                return res.status(400).json({ message: "Thiếu username/password" });
            }

            const user = await User.findOne({ where: { username } });
            if (!user) return res.status(401).json({ message: "Sai tài khoản hoặc mật khẩu" });

            const ok = await bcrypt.compare(String(password), user.password_hash || "");
            if (!ok) return res.status(401).json({ message: "Sai tài khoản hoặc mật khẩu" });

            const token = signToken(user);
            return res.json({
                token,
                user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role },
            });
        } catch (e) {
            console.error("login error:", e);
            res.status(500).json({ message: "Lỗi server khi đăng nhập" });
        }
    },

    // GET /api/auth/me  (Authorization: Bearer <token>)
    async me(req, res) {
        try {
            const id = req.user?.id;            // ✅ dùng id đã gắn từ middleware
            if (!id) return res.status(401).json({ message: "Unauthenticated" });

            const user = await User.findByPk(id, { attributes: { exclude: ["password_hash"] } });
            if (!user) return res.status(404).json({ message: "Không tìm thấy user" });

            return res.json(user);
        } catch (e) {
            console.error("me error:", e);
            return res.status(500).json({ message: "Lỗi server khi lấy thông tin user" });
        }
    },
};
