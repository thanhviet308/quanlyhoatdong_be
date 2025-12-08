// services/userService.js
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { User } from "../models/User.js";

export async function listUsers({ q = "", page = 1, limit = 20, sort = "id", order = "DESC" }) {
    const where = {};
    if (q) {
        where[Op.or] = [
            { username: { [Op.iLike]: `%${q}%` } },
            { full_name: { [Op.iLike]: `%${q}%` } },
            { email: { [Op.iLike]: `%${q}%` } },
        ];
    }

    const SORT_MAP = { id: "id", created_at: "created_at", username: "username", full_name: "full_name" };
    const sortField = SORT_MAP[String(sort).toLowerCase()] || "id";
    const sortDir = String(order).toUpperCase() === "ASC" ? "ASC" : "DESC";

    const { rows, count } = await User.findAndCountAll({
        where,
        offset: (page - 1) * limit,
        limit,
        order: [[sortField, sortDir]],
        attributes: { exclude: ["password_hash"] },
    });

    return { items: rows, page, limit, total: count, total_pages: Math.ceil(count / limit) };
}

export async function getUserById(id) {
    const it = await User.findByPk(id, { attributes: { exclude: ["password_hash"] } });
    return it;
}

export async function createUser({ username, password, full_name, email, role }) {
    if (!username || !password || !full_name) {
        const err = new Error("Thiếu username/password/full_name");
        err.status = 400;
        throw err;
    }
    username = String(username).trim();
    full_name = String(full_name).trim();
    if (!username) {
        const err = new Error("username không được rỗng");
        err.status = 400;
        throw err;
    }
    const existed = await User.findOne({ where: { username } });
    if (existed) {
        const err = new Error("Username đã tồn tại");
        err.status = 409;
        throw err;
    }
    const password_hash = await bcrypt.hash(String(password), 10);
    const roleUp = role ? String(role).toUpperCase() : "STUDENT";
    const finalRole = ["ADMIN", "TEACHER", "STUDENT"].includes(roleUp) ? roleUp : "STUDENT";

    const it = await User.create({
        username,
        password_hash,
        full_name,
        email: email ? String(email).trim() : null,
        role: finalRole,
    });
    await it.reload();
    const json = it.toJSON();
    delete json.password_hash;
    return json;
}

export async function updateUser(id, body) {
    const it = await User.findByPk(id);
    if (!it) return null;

    const { password, new_password, ...rest } = body || {};
    const updates = {};
    for (const k of ["username", "full_name", "email", "role"]) {
        if (k in rest) updates[k] = rest[k];
    }
    if (typeof updates.username === "string") {
        updates.username = updates.username.trim();
        if (!updates.username) {
            const err = new Error("username không được rỗng");
            err.status = 400;
            throw err;
        }
    }
    if (typeof updates.full_name === "string") updates.full_name = updates.full_name.trim();
    if (typeof updates.email === "string") updates.email = updates.email.trim();
    if ("email" in updates && !updates.email) updates.email = null;
    if (typeof updates.role !== "undefined") {
        const roleUp = String(updates.role).toUpperCase();
        if (!["ADMIN", "TEACHER", "STUDENT"].includes(roleUp)) {
            const err = new Error("role không hợp lệ (ADMIN|TEACHER|STUDENT)");
            err.status = 400;
            throw err;
        }
        updates.role = roleUp;
    }
    if (updates.username && updates.username !== it.username) {
        const exist = await User.findOne({ where: { username: updates.username, id: { [Op.ne]: it.id } } });
        if (exist) {
            const err = new Error("Username đã tồn tại");
            err.status = 409;
            throw err;
        }
    }
    const nextPassword = password || new_password;
    if (nextPassword) {
        if (String(nextPassword).length < 4) {
            const err = new Error("Mật khẩu tối thiểu 4 ký tự");
            err.status = 400;
            throw err;
        }
        updates.password_hash = await bcrypt.hash(String(nextPassword), 10);
    }
    if (Object.keys(updates).length === 0) {
        const err = new Error("Không có thay đổi nào để cập nhật");
        err.status = 400;
        throw err;
    }
    await it.update(updates, { fields: Object.keys(updates) });
    await it.reload();
    const json = it.toJSON();
    delete json.password_hash;
    return json;
}

export async function removeUser(id) {
    const it = await User.findByPk(id);
    if (!it) return false;
    await it.destroy();
    return true;
}

export async function changePassword(id, { old_password, new_password }) {
    if (!new_password) {
        const err = new Error("Thiếu new_password");
        err.status = 400;
        throw err;
    }
    const it = await User.findByPk(id);
    if (!it) return null;
    if (old_password) {
        const ok = await bcrypt.compare(String(old_password), it.password_hash || "");
        if (!ok) {
            const err = new Error("Mật khẩu cũ không đúng");
            err.status = 400;
            throw err;
        }
    }
    const password_hash = await bcrypt.hash(String(new_password), 10);
    await it.update({ password_hash });
    return true;
}

export default {
    listUsers,
    getUserById,
    createUser,
    updateUser,
    removeUser,
    changePassword,
};
