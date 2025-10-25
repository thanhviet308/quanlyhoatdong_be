// controllers/activityController.js
import { Activity } from "../models/Activity.js";
import { Op } from "sequelize";

// Map trạng thái VI <-> EN
const VI2EN = {
    "Đang mở": "OPEN",
    "Đang diễn ra": "ONGOING",
    "Kết thúc": "CLOSED",
};
const EN2VI = {
    OPEN: "Đang mở",
    ONGOING: "Đang diễn ra",
    CLOSED: "Kết thúc",
};
function vnToEnStatus(s = "") {
    const t = String(s).trim();
    return VI2EN[t] || (t.toLowerCase().includes("diễn") ? "ONGOING" : t.toLowerCase().includes("kết") ? "CLOSED" : t.toLowerCase().includes("mở") ? "OPEN" : undefined);
}

// Tính trạng thái EN theo thời gian hiện tại
function computeStatusEN(start, end, now = new Date()) {
    const st = start ? new Date(start) : null;
    const en = end ? new Date(end) : null;
    if (en && now > en) return "CLOSED";
    if (st && now >= st && (!en || now <= en)) return "ONGOING";
    return "OPEN";
}

async function maybeAutoUpdateStatus(item) {
    try {
        const next = computeStatusEN(item.start_time, item.end_time, new Date());
        if (next && item.status !== next) {
            await item.update({ status: next });
            item.status = next;
        }
    } catch (e) { /* ignore */ }
}

// 🧭 Danh sách hoạt động (GET /api/activities)
export async function list(req, res) {
    try {
        const q = req.query.q?.trim() || "";
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const offset = (page - 1) * limit;

        const where = {};
        // Lọc theo trạng thái: chấp nhận cả VI và EN, lưu EN vào where
        const stRaw = req.query.status ? String(req.query.status).trim() : "";
        const stEn = ["OPEN", "ONGOING", "CLOSED"].includes(stRaw.toUpperCase())
            ? stRaw.toUpperCase()
            : vnToEnStatus(stRaw);
        if (stEn) where.status = stEn;
        if (q) {
            where[Op.or] = [
                { title: { [Op.iLike]: `%${q}%` } },
                { description: { [Op.iLike]: `%${q}%` } },
            ];
        }

        // Sắp xếp: mặc định theo created_at DESC; cho phép ?sort=&order=
        const sortRaw = String(req.query.sort || '').toLowerCase();
        const orderRaw = String(req.query.order || '').toUpperCase();
        const SORT_MAP = {
            id: 'id',
            created_at: 'created_at',
            start_time: 'start_time',
            end_time: 'end_time',
            title: 'title',
        };
        const sortField = SORT_MAP[sortRaw] || 'created_at';
        const sortDir = orderRaw === 'ASC' ? 'ASC' : 'DESC';

        const { rows, count } = await Activity.findAndCountAll({
            where,
            offset,
            limit,
            order: [[sortField, sortDir]],
        });

        // Tự động chuyển trạng thái theo thời gian (OPEN -> ONGOING -> CLOSED)
        for (const it of rows) { await maybeAutoUpdateStatus(it); }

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
        await maybeAutoUpdateStatus(item);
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
            location,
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

        // Chuẩn hoá trạng thái: DB lưu EN
        // Nếu client không gửi, tính theo thời gian (OPEN/ONGOING/CLOSED)
        let statusFinal;
        if (typeof status === "string" && status.trim()) {
            const en = vnToEnStatus(status) || status.toUpperCase();
            if (["OPEN", "ONGOING", "CLOSED"].includes(en)) statusFinal = en;
        }

        const newActivity = await Activity.create({
            title,
            description,
            location,
            start_time,
            end_time,
            reg_start,
            reg_end,
            capacity,
            status: statusFinal || computeStatusEN(start_time, end_time, new Date()),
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

        const patch = { ...req.body };
        if (patch.status) {
            const en = vnToEnStatus(patch.status) || String(patch.status).toUpperCase();
            if (["OPEN", "ONGOING", "CLOSED"].includes(en)) patch.status = en;
            else delete patch.status; // giá trị không hợp lệ thì bỏ qua
        }

        await item.update(patch);
        // Sau khi cập nhật thời gian, tự đồng bộ trạng thái
        await maybeAutoUpdateStatus(item);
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
