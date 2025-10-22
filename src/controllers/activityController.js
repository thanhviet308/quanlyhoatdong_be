// controllers/activityController.js
import { Activity } from "../models/Activity.js";
import { Op } from "sequelize";

// 🧭 Danh sách hoạt động (GET /api/activities)
export async function list(req, res) {
    try {
        const q = req.query.q?.trim() || "";
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const offset = (page - 1) * limit;

        const where = {};
        if (q) {
            where[Op.or] = [
                { title: { [Op.iLike]: `%${q}%` } },
                { description: { [Op.iLike]: `%${q}%` } },
            ];
        }

        const { rows, count } = await Activity.findAndCountAll({
            where,
            offset,
            limit,
            order: [["created_at", "DESC"]],
        });

        res.json({
            data: rows,
            total: count,
            page,
            pages: Math.ceil(count / limit),
        });
    } catch (err) {
        console.error("❌ Lỗi khi lấy danh sách hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi lấy danh sách hoạt động" });
    }
}

// 📌 Xem chi tiết (GET /api/activities/:id)
export async function getById(req, res) {
    try {
        const id = Number(req.params.id);
        const item = await Activity.findByPk(id);
        if (!item) return res.status(404).json({ message: "Không tìm thấy hoạt động" });
        res.json(item);
    } catch (err) {
        console.error("❌ Lỗi khi lấy chi tiết hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi lấy chi tiết hoạt động" });
    }
}

// 📝 Tạo mới (POST /api/activities)
export async function create(req, res) {
    try {
        const {
            title,
            description,
            start_time,
            end_time,
            reg_start,
            reg_end,
            capacity,
            status,
            created_by,
        } = req.body;

        if (!title || !reg_start || !reg_end) {
            return res.status(400).json({ message: "Thiếu dữ liệu bắt buộc (title, reg_start, reg_end)" });
        }

        const newActivity = await Activity.create({
            title,
            description,
            start_time,
            end_time,
            reg_start,
            reg_end,
            capacity,
            status,
            created_by,
        });

        res.status(201).json({ message: "Tạo hoạt động thành công", data: newActivity });
    } catch (err) {
        console.error("❌ Lỗi khi tạo hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi tạo hoạt động" });
    }
}

// ✏️ Cập nhật (PUT /api/activities/:id)
export async function update(req, res) {
    try {
        const id = Number(req.params.id);
        const item = await Activity.findByPk(id);
        if (!item) return res.status(404).json({ message: "Không tìm thấy hoạt động" });

        await item.update(req.body);
        res.json({ message: "Cập nhật hoạt động thành công", data: item });
    } catch (err) {
        console.error("❌ Lỗi khi cập nhật hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi cập nhật hoạt động" });
    }
}

// 🚫 Xoá (DELETE /api/activities/:id)
export async function remove(req, res) {
    try {
        const id = Number(req.params.id);
        const item = await Activity.findByPk(id);
        if (!item) return res.status(404).json({ message: "Không tìm thấy hoạt động" });

        await item.destroy();
        res.json({ message: "Đã xoá hoạt động thành công", id });
    } catch (err) {
        console.error("❌ Lỗi khi xoá hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi xoá hoạt động" });
    }
}
