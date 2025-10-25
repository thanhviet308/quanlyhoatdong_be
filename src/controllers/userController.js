import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { User } from "../models/User.js";

// Helper: chỉ cho phép update một số field
const ALLOWED_UPDATE_FIELDS = ["username", "full_name", "email", "role"];

export const userController = {
    // GET /api/users?q=&page=&limit=
    async list(req, res) {
        try {
            const page = Math.max(parseInt(req.query.page) || 1, 1);
            const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
            const q = (req.query.q || "").toString().trim();

            const where = {};
            if (q) {
                where[Op.or] = [
                    { username: { [Op.iLike]: `%${q}%` } },
                    { full_name: { [Op.iLike]: `%${q}%` } },
                    { email: { [Op.iLike]: `%${q}%` } },
                ];
            }

            // Cho phép sắp xếp qua ?sort=&order= (mặc định id DESC)
            const sortRaw = String(req.query.sort || '').toLowerCase();
            const orderRaw = String(req.query.order || '').toUpperCase();
            const SORT_MAP = { id: 'id', created_at: 'created_at', username: 'username', full_name: 'full_name' };
            const sortField = SORT_MAP[sortRaw] || 'id';
            const sortDir = orderRaw === 'ASC' ? 'ASC' : 'DESC';

            const { rows, count } = await User.findAndCountAll({
                where,
                offset: (page - 1) * limit,
                limit,
                order: [[sortField, sortDir]],
                attributes: { exclude: ["password_hash"] },
            });

            res.json({
                items: rows,
                page,
                limit,
                total: count,
                total_pages: Math.ceil(count / limit),
            });
        } catch (e) {
            console.error("list users error:", e);
            res.status(500).json({ message: "Lỗi server khi lấy danh sách users" });
        }
    },

    // GET /api/users/:id
    async detail(req, res) {
        try {
            const id = Number(req.params.id);
            const it = await User.findByPk(id, {
                attributes: { exclude: ["password_hash"] },
            });
            if (!it) return res.status(404).json({ message: "Không tìm thấy user" });
            res.json(it);
        } catch (e) {
            console.error("detail user error:", e);
            res.status(500).json({ message: "Lỗi server khi lấy user" });
        }
    },

    // POST /api/users  {username, password, full_name, email?, role?}
    // POST /api/users  {username, password, full_name, email?, role?}
    async create(req, res) {
        try {
            let { username, password, full_name, email, role } = req.body || {};

            console.log("🟢 Body nhận từ FE (create):", req.body);

            // ===== Kiểm tra dữ liệu bắt buộc =====
            if (!username || !password || !full_name) {
                return res.status(400).json({
                    message: "Thiếu username/password/full_name",
                });
            }

            username = String(username).trim();
            full_name = String(full_name).trim();
            if (!username) {
                return res.status(400).json({ message: "username không được rỗng" });
            }

            // ===== Kiểm tra trùng username =====
            const existed = await User.findOne({ where: { username } });
            if (existed) {
                return res.status(409).json({ message: "Username đã tồn tại" });
            }

            // ===== Hash mật khẩu =====
            const password_hash = await bcrypt.hash(String(password), 10);

            // ===== Xử lý role =====
            const roleUp = role ? String(role).toUpperCase() : "STUDENT";
            const finalRole = ["ADMIN", "TEACHER", "STUDENT"].includes(roleUp)
                ? roleUp
                : "STUDENT";

            // ===== Tạo user mới =====
            const it = await User.create({
                username,
                password_hash,
                full_name,
                email: email ? String(email).trim() : null,
                role: finalRole,
            });

            await it.reload(); // đảm bảo lấy lại từ DB (có created_at, id,...)

            const json = it.toJSON();
            delete json.password_hash; // ẩn hash trả về FE

            console.log("🟢 User mới tạo:", json);

            return res.status(201).json(json);
        } catch (e) {
            console.error("❌ create user error:", e);
            return res.status(500).json({
                message: "Lỗi server khi tạo user",
                detail: e?.message,
            });
        }
    },


    // PUT /api/users/:id
    // Update info (có thể đổi mật khẩu qua password/new_password)
    async update(req, res) {
        try {
            const id = Number(req.params.id);
            const it = await User.findByPk(id);
            if (!it) return res.status(404).json({ message: "Không tìm thấy user" });

            const body = req.body || {};
            const { password, new_password } = body;

            const updates = {};
            for (const k of ["username", "full_name", "email", "role"]) {
                if (k in body) updates[k] = body[k];
            }

            // chuẩn hoá
            if (typeof updates.username === "string") {
                updates.username = updates.username.trim();
                if (!updates.username) {
                    return res.status(400).json({ message: "username không được rỗng" });
                }
            }
            if (typeof updates.full_name === "string") updates.full_name = updates.full_name.trim();
            if (typeof updates.email === "string") updates.email = updates.email.trim();
            if ("email" in updates && !updates.email) updates.email = null;

            if (typeof updates.role !== "undefined") {
                const roleUp = String(updates.role).toUpperCase();
                if (!["ADMIN", "TEACHER", "STUDENT"].includes(roleUp)) {
                    return res.status(400).json({ message: "role không hợp lệ (ADMIN|TEACHER|STUDENT)" });
                }
                updates.role = roleUp;
            }

            // check trùng username (loại trừ chính mình)
            if (updates.username && updates.username !== it.username) {
                const exist = await User.findOne({
                    where: { username: updates.username, id: { [Op.ne]: it.id } },
                });
                if (exist) return res.status(409).json({ message: "Username đã tồn tại" });
            }

            // đổi password nếu có gửi
            const nextPassword = password || new_password;
            if (nextPassword) {
                if (String(nextPassword).length < 4) {
                    return res.status(400).json({ message: "Mật khẩu tối thiểu 4 ký tự" });
                }
                updates.password_hash = await bcrypt.hash(String(nextPassword), 10);
            }

            if (Object.keys(updates).length === 0) {
                return res.status(400).json({ message: "Không có thay đổi nào để cập nhật" });
            }

            // Cách A: update bằng instance (được), ép chỉ định fields và reload
            await it.update(updates, { fields: Object.keys(updates) });
            await it.reload();

            // (Nếu vẫn “cứng đầu”, thử Cách B: update trực tiếp model)
            // const [n, rows] = await User.update(updates, { where: { id }, returning: true });
            // const itNew = rows?.[0];

            const json = it.toJSON(); // hoặc (itNew || it).toJSON()
            delete json.password_hash;
            return res.json(json);
        } catch (e) {
            console.error("update user error:", e);
            return res.status(500).json({ message: "Lỗi server khi cập nhật user" });
        }
    },

    // DELETE /api/users/:id  (xóa hẳn record)
    async remove(req, res) {
        try {
            const id = Number(req.params.id);
            const it = await User.findByPk(id);
            if (!it) return res.status(404).json({ message: "Không tìm thấy user" });

            await it.destroy();
            res.json({ message: "Đã xóa user", id });
        } catch (e) {
            console.error("delete user error:", e);
            res.status(500).json({ message: "Lỗi server khi xóa user" });
        }
    },
    async changePassword(req, res) {
        try {
            const id = Number(req.params.id);
            const { old_password, new_password } = req.body || {};
            if (!new_password) {
                return res.status(400).json({ message: "Thiếu new_password" });
            }

            const it = await User.findByPk(id);
            if (!it) return res.status(404).json({ message: "Không tìm thấy user" });

            // nếu muốn bắt buộc nhập mật khẩu cũ, bật khối này
            if (old_password) {
                const ok = await bcrypt.compare(String(old_password), it.password_hash || "");
                if (!ok) return res.status(400).json({ message: "Mật khẩu cũ không đúng" });
            }

            const password_hash = await bcrypt.hash(String(new_password), 10);
            await it.update({ password_hash });

            return res.json({ message: "Đổi mật khẩu thành công" });
        } catch (e) {
            console.error("change password error:", e);
            return res.status(500).json({ message: "Lỗi server khi đổi mật khẩu" });
        }
    },
};
