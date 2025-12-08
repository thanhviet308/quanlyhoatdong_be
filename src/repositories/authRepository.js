// repositories/authRepository.js
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";
const JWT_EXPIRES = process.env.JWT_EXPIRES || "7d";

const norm = {
    username: (u) => String(u || "").trim().toLowerCase(),
    name: (s) => String(s || "").trim(),
    email: (e) => String(e || "").trim().toLowerCase(),
};

export function signToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role, username: user.username },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES },
    );
}

export async function register({ username, password, full_name, email }) {
    username = norm.username(username);
    full_name = norm.name(full_name);
    email = norm.email(email);

    if (!username || !password || !full_name) {
        const err = new Error("Thiếu username/password/full_name");
        err.status = 400;
        throw err;
    }
    if (String(password).length < 6) {
        const err = new Error("Mật khẩu phải từ 6 ký tự");
        err.status = 400;
        throw err;
    }

    const exist = await User.findOne({ where: { username } });
    if (exist) {
        const err = new Error("Username đã tồn tại");
        err.status = 409;
        throw err;
    }

    const password_hash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
        username,
        password_hash,
        full_name,
        email: email || null,
        role: "STUDENT",
    });
    return { id: user.id, username: user.username, full_name: user.full_name, role: user.role };
}

export async function login({ username, password }) {
    username = norm.username(username);
    if (!username || !password) {
        const err = new Error("Thiếu username/password");
        err.status = 400;
        throw err;
    }
    const user = await User.findOne({ where: { username } });
    if (!user) {
        const err = new Error("Sai tài khoản hoặc mật khẩu");
        err.status = 401;
        throw err;
    }
    const ok = await bcrypt.compare(String(password), user.password_hash || "");
    if (!ok) {
        const err = new Error("Sai tài khoản hoặc mật khẩu");
        err.status = 401;
        throw err;
    }
    const token = signToken(user);
    return {
        token,
        user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role },
    };
}

export async function getMe({ userId }) {
    const user = await User.findByPk(userId, { attributes: { exclude: ["password_hash"] } });
    if (!user) return null;
    return user;
}

export default { register, login, getMe, signToken };
