// repositories/userRepository.js
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { QueryTypes } from "sequelize";
import { sequelize } from "../config/database.js";
import { User } from "../models/User.js";

export async function listUsers({ q = "", page = 1, limit = 20, sort = "id", order = "DESC" }) {
    const safeLimit = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const safePage = Math.max(parseInt(page) || 1, 1);
    const safeSort = String(sort || 'id');
    const safeOrder = String(order || 'DESC');
    try {
        const rows = await sequelize.query(
            `SELECT * FROM public.fn_users_list(:q, :sort, :order, :page, :limit)`,
            {
                replacements: { q: q || '', sort: safeSort, order: safeOrder, page: safePage, limit: safeLimit },
                type: QueryTypes.SELECT,
            }
        );
        const total = rows?.length ? Number(rows[0].total_count || 0) : 0;
        return {
            items: rows.map(r => ({
                id: r.id,
                username: r.username,
                full_name: r.full_name,
                email: r.email,
                role: r.role,
                created_at: r.created_at,
            })),
            page: safePage,
            limit: safeLimit,
            total,
            total_pages: Math.max(Math.ceil(total / safeLimit), 1),
        };
    } catch (err) {
        if (String(err?.parent?.code) !== '42883') throw err; // function missing? fallback ORM
        const where = {};
        if (q) {
            where[Op.or] = [
                { username: { [Op.iLike]: `%${q}%` } },
                { full_name: { [Op.iLike]: `%${q}%` } },
                { email: { [Op.iLike]: `%${q}%` } },
            ];
        }
        const SORT_MAP = { id: "id", created_at: "created_at", username: "username", full_name: "full_name" };
        const sortField = SORT_MAP[String(safeSort).toLowerCase()] || "id";
        const sortDir = String(safeOrder).toUpperCase() === "ASC" ? "ASC" : "DESC";
        const { rows, count } = await User.findAndCountAll({
            where,
            offset: (safePage - 1) * safeLimit,
            limit: safeLimit,
            order: [[sortField, sortDir]],
            attributes: { exclude: ["password_hash"] },
        });
        return { items: rows, page: safePage, limit: safeLimit, total: count, total_pages: Math.ceil(count / safeLimit) };
    }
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

    // Ưu tiên dùng procedure nếu có
    try {
        await sequelize.query(
            `CALL public.sp_user_create(:username, :password_hash, :full_name, :email, :role)`,
            {
                replacements: {
                    username,
                    password_hash,
                    full_name,
                    email: email ? String(email).trim() : null,
                    role: finalRole,
                },
            },
        );
    } catch (err) {
        if (String(err?.parent?.code) === '42883') {
            // procedure không tồn tại → fallback ORM
            const itFallback = await User.create({
                username,
                password_hash,
                full_name,
                email: email ? String(email).trim() : null,
                role: finalRole,
            });
            await itFallback.reload();
            const json = itFallback.toJSON();
            delete json.password_hash;
            return json;
        }
        throw err;
    }
    const it = await User.findOne({ where: { username } });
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
    try {
        await sequelize.query(
            `CALL public.sp_user_update(:id, :username, :full_name, :email, :role, :password_hash)`,
            {
                replacements: {
                    id: it.id,
                    username: updates.username ?? null,
                    full_name: updates.full_name ?? null,
                    email: updates.email ?? null,
                    role: updates.role ?? null,
                    password_hash: updates.password_hash ?? null,
                },
            },
        );
    } catch (err) {
        if (String(err?.parent?.code) === '42883') {
            await it.update(updates, { fields: Object.keys(updates) });
        } else {
            throw err;
        }
    }
    await it.reload();
    const json = it.toJSON();
    delete json.password_hash;
    return json;
}

export async function removeUser(id) {
    const it = await User.findByPk(id);
    if (!it) return false;
    try {
        await sequelize.query(`CALL public.sp_user_delete(:id)`, { replacements: { id: it.id } });
        return true;
    } catch (err) {
        if (String(err?.parent?.code) === '42883') {
            await it.destroy();
            return true;
        }
        throw err;
    }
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
    try {
        await sequelize.query(`CALL public.sp_user_change_password(:id, :password_hash)`, {
            replacements: { id: it.id, password_hash },
        });
    } catch (err) {
        if (String(err?.parent?.code) === '42883') {
            await it.update({ password_hash });
        } else {
            throw err;
        }
    }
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
