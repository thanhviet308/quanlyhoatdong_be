// public/assets/js/activity-admin.js
(function () {
    // ====== Cấu hình ======
    const API_BASE = (typeof window !== "undefined" && window.API_BASE) ? window.API_BASE : "/api";
    const LIMIT = 10;

    // Expose module ra window để file chung gọi init()
    const ActivityAdmin = { _inited: false, init };
    window.ActivityAdmin = ActivityAdmin;

    // ====== STATE ======
    let page = 1, q = "", statusFilter = "";

    // ====== INIT ======
    async function init() {
        if (ActivityAdmin._inited) return;
        ActivityAdmin._inited = true;

        // (tuỳ) chặn quyền: nếu BE có /auth/me
        try { await guardAdminIfAvailable(); } catch { }

        // Bind UI
        qs("#btn_act_search")?.addEventListener("click", () => load(1));
        qs("#act_q")?.addEventListener("keydown", (e) => { if (e.key === "Enter") load(1); });
        qs("#act_status")?.addEventListener("change", () => load(1));

        qs("#btn_act_open_create")?.addEventListener("click", () => openForm("create"));
        qs("#act_close_btn")?.addEventListener("click", closeForm);
        qs("#act_submit_btn")?.addEventListener("click", submitForm);

        // Lần đầu
        load(1);
    }

    // ====== API helpers (độc lập) ======
    function token() { try { return localStorage.getItem("token") || ""; } catch { return ""; } }

    async function apiGet(path) {
        const res = await fetch(API_BASE + path, {
            headers: { Authorization: token() ? `Bearer ${token()}` : "" }
        });
        const body = await safeJson(res);
        if (!res.ok) throw new Error(body?.message || `GET ${res.status}`);
        return body || {};
    }

    async function apiSend(path, method, body) {
        const res = await fetch(API_BASE + path, {
            method,
            headers: {
                "Content-Type": "application/json",
                Authorization: token() ? `Bearer ${token()}` : ""
            },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await safeJson(res);
        if (!res.ok) throw new Error(data?.message || `${method} ${res.status}`);
        return data || {};
    }

    async function guardAdminIfAvailable() {
        try {
            const me = await apiGet("/auth/me");
            const raw = me?.role || me?.vai_tro?.ma || me?.vai_tro || "";
            const role = String(raw).trim().toUpperCase();
            if (role !== "ADMIN" && role !== "TEACHER") {
                // Sẽ được xử lý ở admin.js nếu có
                // alert("Bạn không có quyền truy cập trang này (chỉ TEACHER/ADMIN).");
                // location.href = "./403.html";
            }
        } catch {
            // Không có /auth/me thì bỏ qua
        }
    }

    // ====== LIST ======
    async function load(p = 1) {
        page = p;
        q = gv("act_q").trim();
        statusFilter = qs("#act_status")?.value || "";

        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("limit", String(LIMIT));
        // Sắp xếp ID tăng dần theo yêu cầu
        params.set("sort", "id");
        params.set("order", "ASC");
        if (q) params.set("q", q);
        // Nếu có bộ lọc trạng thái, map VI->EN trước khi gửi
        if (statusFilter) params.set("status", viToEnStatus(statusFilter) || statusFilter);

        try {
            const json = await apiGet(`/activities?${params.toString()}`);
            renderTable(json.data || json.items || json.rows || []);
            renderPagination(json.page || 1, json.pages || json.total_pages || 1, json.total || json.count || 0);
        } catch (e) {
            qs("#act_total_info") && (qs("#act_total_info").textContent = "Lỗi tải dữ liệu");
            qs("#act_tbody") && (qs("#act_tbody").innerHTML = "");
            qs("#act_pagination") && (qs("#act_pagination").innerHTML = "");
            console.error(e);
        }
    }

    function renderTable(items) {
        const tbody = qs("#act_tbody");
        if (!tbody) return;
        if (!items.length) {
            tbody.innerHTML = `<tr><td colspan="7" class="muted">Chưa có hoạt động nào</td></tr>`;
            return;
        }

        tbody.innerHTML = items.map((it) => {
            const time = `${fmtDateTime(it.start_time)} → ${fmtDateTime(it.end_time)}`;
            const reg = `${fmtDateOnly(it.reg_start)} → ${fmtDateOnly(it.reg_end)}`;
            const cap = (it.capacity ?? "") === "" ? "Không giới hạn" : it.capacity;
            const statusEn = (it.status || "OPEN").toString().toUpperCase();
            const statusText = enToViStatus(statusEn);
            // const toggleText = statusEn === "OPEN" ? "Đóng" : "Mở"; // bỏ nút Mở/Đóng theo yêu cầu

            return `
                <tr class="click-row" data-id="${it.id}">
          <td>${it.id}</td>
                                <td>
                                    <div>${escapeHtml(it.title || "")}</div>
                                    ${it.location ? `<div class="muted" style="font-size:12px">${escapeHtml(it.location)}</div>` : ''}
                                </td>
          <td><div class="muted">${time}</div></td>
          <td><div class="muted">${reg}</div></td>
          <td>${cap}</td>
          <td><span class="badge ${statusClass(statusEn)}">${statusText}</span></td>
                    <td>
                        <button class="btn-act-edit" data-item='${htmlJson(it)}'>Sửa</button>
            <button class="btn-act-del danger" data-id="${it.id}">Xoá</button>
          </td>
        </tr>
      `;
        }).join("");

        // Event delegation cho action buttons
        tbody.querySelectorAll(".btn-act-edit").forEach(btn => {
            btn.addEventListener("click", () => {
                const item = JSON.parse(btn.getAttribute("data-item"));
                openForm("edit", item);
            });
        });
        tbody.querySelectorAll(".btn-act-del").forEach(btn => {
            btn.addEventListener("click", async () => {
                const id = Number(btn.getAttribute("data-id"));
                if (!confirm("Xoá hoạt động này vĩnh viễn?")) return;
                try {
                    await apiSend(`/activities/${id}`, "DELETE");
                    alert("Đã xoá hoạt động thành công.");
                    await load(page);
                }
                catch (e) { alert("Xoá thất bại: " + (e?.message || "")); }
            });
        });
        // Click cả hàng để mở chi tiết, trừ khi bấm vào nút trong cột Thao tác
        tbody.querySelectorAll("tr.click-row").forEach(tr => {
            tr.addEventListener("click", (e) => {
                const target = e.target;
                if (target && (target.closest('button') || target.tagName === 'BUTTON')) return;
                const id = Number(tr.getAttribute('data-id'));
                if (Number.isFinite(id) && id > 0) {
                    location.href = `activity-detail.html?id=${id}`;
                }
            });
        });
    }

    function renderPagination(p, pages, total) {
        qs("#act_total_info") && (qs("#act_total_info").textContent = `Tổng: ${total} • Trang ${p}/${pages}`);
        const el = qs("#act_pagination");
        if (!el) return;
        if (pages <= 1) { el.innerHTML = ""; return; }

        let html = "";
        const prev = Math.max(1, p - 1), next = Math.min(pages, p + 1);
        html += `<button data-go="1">&laquo;</button>`;
        html += `<button data-go="${prev}">&lsaquo;</button>`;
        for (let i = Math.max(1, p - 2); i <= Math.min(pages, p + 2); i++) {
            html += `<button data-go="${i}" class="${i === p ? "active" : ""}">${i}</button>`;
        }
        html += `<button data-go="${next}">&rsaquo;</button>`;
        html += `<button data-go="${pages}">&raquo;</button>`;
        el.innerHTML = html;

        el.querySelectorAll("button").forEach(b =>
            b.addEventListener("click", () => load(Number(b.getAttribute("data-go"))))
        );
    }

    // ====== FORM ======
    function openForm(mode = "create", item = null) {
        const box = qs("#act_form_box");
        if (!box) return;
        box.dataset.mode = mode;
        sv("act_form_out", "");

        if (mode === "create") {
            qs("#act_form_title").textContent = "➕ Tạo hoạt động mới";
            qs("#act_submit_btn").textContent = "Tạo";
            resetForm();
        } else {
            qs("#act_form_title").textContent = "✏️ Sửa hoạt động";
            qs("#act_submit_btn").textContent = "Lưu";
            fillForm(item);
        }
        show(box);
    }
    function closeForm() { hide(qs("#act_form_box")); }

    function resetForm() {
        sv("act_id", ""); sv("act_title", ""); sv("act_desc", "");
        // Hỗ trợ cả 2 biến thể UI: tách ngày/giờ hoặc datetime-local
        if (qs('#act_start_date')) { sv("act_start_date", ""); sv("act_start_time", ""); }
        if (qs('#act_end_date')) { sv("act_end_date", ""); sv("act_end_time", ""); }
        if (qs('#act_start')) sv("act_start", "");
        if (qs('#act_end')) sv("act_end", "");
        sv("act_reg_start", ""); sv("act_reg_end", "");
        sv("act_capacity", ""); sv("act_status_input", "Đang mở");
        sv("act_location", "");
    }
    function fillForm(it) {
        sv("act_id", it.id);
        sv("act_title", it.title || "");
        sv("act_desc", it.description || "");
        sv("act_location", it.location ?? "");
        if (qs('#act_start_date')) {
            sv("act_start_date", toInputDate(it.start_time));
            sv("act_start_time", toInputTime(it.start_time));
        }
        if (qs('#act_end_date')) {
            sv("act_end_date", toInputDate(it.end_time));
            sv("act_end_time", toInputTime(it.end_time));
        }
        if (qs('#act_start')) sv("act_start", toInputDateTime(it.start_time));
        if (qs('#act_end')) sv("act_end", toInputDateTime(it.end_time));
        sv("act_reg_start", toInputDate(it.reg_start));
        sv("act_reg_end", toInputDate(it.reg_end));
        sv("act_capacity", it.capacity ?? "");
        const statusEn = (it.status || "OPEN").toString().toUpperCase();
        sv("act_status_input", enToViStatus(statusEn));
    }

    async function submitForm() {
        const mode = qs("#act_form_box")?.dataset.mode || "create";
        const id = gv("act_id");
        let start_time = null, end_time = null;
        if (qs('#act_start_date')) {
            const sd = gv("act_start_date");
            const st = gv("act_start_time");
            if (sd) start_time = `${sd}T${st || "00:00"}`;
        }
        if (qs('#act_end_date')) {
            const ed = gv("act_end_date");
            const et = gv("act_end_time");
            if (ed) end_time = `${ed}T${et || "00:00"}`;
        }
        // Fallback cho dạng datetime-local trong admin.html
        if (qs('#act_start')) start_time = gv('act_start') || start_time;
        if (qs('#act_end')) end_time = gv('act_end') || end_time;
        const payload = {
            title: gv("act_title").trim(),
            description: gv("act_desc").trim(),
            location: gv("act_location").trim() || null,
            start_time,
            end_time,
            reg_start: gv("act_reg_start"),
            reg_end: gv("act_reg_end"),
            capacity: gv("act_capacity") ? Number(gv("act_capacity")) : null,
            // map VI->EN để lưu DB mã EN
            status: viToEnStatus(qs("#act_status_input")?.value) || undefined,
        };

        if (!payload.title || !payload.reg_start || !payload.reg_end) {
            sv("act_form_out", "Thiếu dữ liệu bắt buộc (Tiêu đề, Ngày mở Đăng ký, Ngày đóng Đăng ký)");
            return;
        }

        try {
            if (mode === "create") await apiSend(`/activities`, "POST", payload);
            else await apiSend(`/activities/${id}`, "PUT", payload);
            sv("act_form_out", mode === "create" ? "Đã tạo hoạt động thành công ✓" : "Đã cập nhật thành công ✓");
            await load(page);
            setTimeout(closeForm, 1000);
        } catch (e) {
            sv("act_form_out", e.message || "Lỗi lưu hoạt động");
        }
    }

    // ====== Utils ======
    function qs(s) { return document.querySelector(s); }
    function gv(id) { return document.getElementById(id)?.value || ""; }
    function sv(id, v) { const el = document.getElementById(id); if (el) el.value = v ?? ""; }
    function show(el) { el?.classList.remove("hidden"); }
    function hide(el) { el?.classList.add("hidden"); }

    // Chỉ lấy ngày (cho cột Ngày bắt đầu/kết thúc)
    function fmtDateOnly(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        return d.toLocaleDateString("vi-VN");
    }

    function fmtDateTime(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // Dành cho input type="date"
    function toInputDate(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    // Dành cho input type="time"
    function toInputTime(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // Dành cho input type="datetime-local"
    function toInputDateTime(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function statusClass(s) {
        const upper = String(s).toUpperCase();
        switch (upper) {
            case "OPEN": return "badge-ok";
            case "ONGOING": return "badge-warn";
            case "CLOSED": return "badge-danger";
            case "DRAFT": return "badge-warn";
            case "PUBLISHED": return "badge-ok";
            case "CLOSED": return "badge-danger";
            default: return "";
        }
    }
    // Map VI<->EN cho trạng thái hoạt động
    function viToEnStatus(s) {
        const t = String(s || "").trim();
        if (t === "Đang mở") return "OPEN";
        if (t === "Đang diễn ra") return "ONGOING";
        if (t === "Kết thúc") return "CLOSED";
        return undefined;
    }
    function enToViStatus(s) {
        const up = String(s || "").toUpperCase();
        if (up === "OPEN") return "Đang mở";
        if (up === "ONGOING") return "Đang diễn ra";
        if (up === "CLOSED") return "Kết thúc";
        return s || "";
    }
    function escapeHtml(str) {
        return String(str ?? "")
            .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
    }
    function htmlJson(obj) { return escapeHtml(JSON.stringify(obj)); }
    async function safeJson(res) { try { return await res.json(); } catch { return null; } }
})();