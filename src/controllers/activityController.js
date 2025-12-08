// controllers/activityController.js
import {
    listActivities,
    getActivityById,
    createActivity,
    updateActivity,
    removeActivity,
} from "../repositories/activityRepository.js";

// 🧭 Danh sách hoạt động (GET /api/activities)
export async function list(req, res) {
    try {
        const q = req.query.q?.trim() || "";
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const sort = String(req.query.sort || '').toLowerCase();
        const order = String(req.query.order || '').toUpperCase();
        const status = req.query.status;

        const result = await listActivities({ q, page, limit, sort, order, status });
        res.json({
            data: result.items,
            total: result.total,
            page: result.page,
            pages: result.pages,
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
        const item = await getActivityById(id);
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
        const newActivity = await createActivity(req.body || {});
        res.status(201).json({ message: "Tạo hoạt động thành công", data: newActivity });
    } catch (err) {
        console.error("❌ Lỗi khi tạo hoạt động:", err);
        const code = err?.status || 500;
        res.status(code).json({ message: err?.message || "Lỗi server khi tạo hoạt động" });
    }
}

// ✏️ Cập nhật (PUT /api/activities/:id)
export async function update(req, res) {
    try {
        const id = Number(req.params.id);
        const item = await updateActivity(id, req.body || {});
        if (!item) return res.status(404).json({ message: "Không tìm thấy hoạt động" });
        res.json({ message: "Cập nhật hoạt động thành công", data: item });
    } catch (err) {
        console.error("❌ Lỗi khi cập nhật hoạt động:", err);
        const code = err?.status || 500;
        res.status(code).json({ message: err?.message || "Lỗi server khi cập nhật hoạt động" });
    }
}

// 🚫 Xoá (DELETE /api/activities/:id)
export async function remove(req, res) {
    try {
        const id = Number(req.params.id);
        const ok = await removeActivity(id);
        if (!ok) return res.status(404).json({ message: "Không tìm thấy hoạt động" });
        res.json({ message: "Đã xoá hoạt động thành công", id });
    } catch (err) {
        console.error("❌ Lỗi khi xoá hoạt động:", err);
        res.status(500).json({ message: "Lỗi server khi xoá hoạt động" });
    }
}
