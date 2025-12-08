import {
    listUsers,
    getUserById,
    createUser,
    updateUser,
    removeUser,
    changePassword,
} from "../repositories/userRepository.js";

// Helper: chỉ cho phép update một số field
const ALLOWED_UPDATE_FIELDS = ["username", "full_name", "email", "role"];

export const userController = {
    // GET /api/users?q=&page=&limit=
    async list(req, res) {
        try {
            const page = Math.max(parseInt(req.query.page) || 1, 1);
            const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
            const q = (req.query.q || "").toString().trim();
            const sort = String(req.query.sort || '').toLowerCase();
            const order = String(req.query.order || '').toUpperCase();
            const result = await listUsers({ q, page, limit, sort, order });
            res.json(result);
        } catch (e) {
            console.error("list users error:", e);
            res.status(500).json({ message: "Lỗi server khi lấy danh sách users" });
        }
    },

    // GET /api/users/:id
    async detail(req, res) {
        try {
            const id = Number(req.params.id);
            const it = await getUserById(id);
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
            const data = await createUser(req.body || {});
            return res.status(201).json(data);
        } catch (e) {
            console.error("❌ create user error:", e);
            const code = e?.status || 500;
            return res.status(code).json({ message: e?.message || "Lỗi server khi tạo user" });
        }
    },


    // PUT /api/users/:id
    // Update info (có thể đổi mật khẩu qua password/new_password)
    async update(req, res) {
        try {
            const id = Number(req.params.id);
            try {
                const json = await updateUser(id, req.body || {});
                if (!json) return res.status(404).json({ message: "Không tìm thấy user" });
                return res.json(json);
            } catch (e) {
                const code = e?.status || 500;
                return res.status(code).json({ message: e?.message || "Lỗi server khi cập nhật user" });
            }
        } catch (e) {
            console.error("update user error:", e);
            return res.status(500).json({ message: "Lỗi server khi cập nhật user" });
        }
    },

    // DELETE /api/users/:id  (xóa hẳn record)
    async remove(req, res) {
        try {
            const id = Number(req.params.id);
            const ok = await removeUser(id);
            if (!ok) return res.status(404).json({ message: "Không tìm thấy user" });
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
            try {
                const ok = await changePassword(id, { old_password, new_password });
                if (ok === null) return res.status(404).json({ message: "Không tìm thấy user" });
                return res.json({ message: "Đổi mật khẩu thành công" });
            } catch (e) {
                const code = e?.status || 500;
                return res.status(code).json({ message: e?.message || "Lỗi server khi đổi mật khẩu" });
            }
        } catch (e) {
            console.error("change password error:", e);
            return res.status(500).json({ message: "Lỗi server khi đổi mật khẩu" });
        }
    },
};
