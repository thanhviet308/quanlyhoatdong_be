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
                alert("Bạn không có quyền truy cập trang này (chỉ TEACHER/ADMIN).");
                location.href = "./403.html";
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
        if (q) params.set("q", q);
        if (statusFilter) params.set("status", statusFilter);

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
            tbody.innerHTML = `<tr><td colspan="7" class="muted">Chưa có hoạt động</td></tr>`;
            return;
        }

        tbody.innerHTML = items.map((it) => {
            const time = `${fmtDate(it.start_time)} → ${fmtDate(it.end_time)}`;
            const reg = `${fmtDate(it.reg_start)} → ${fmtDate(it.reg_end)}`;
            const cap = (it.capacity ?? "") === "" ? "" : it.capacity;
            const status = it.status || "";

            return `
        <tr>
          <td>${it.id}</td>
          <td>${escapeHtml(it.title || "")}</td>
          <td><div class="muted">${time}</div></td>
          <td><div class="muted">${reg}</div></td>
          <td>${cap}</td>
          <td><span class="badge ${statusClass(status)}">${status}</span></td>
          <td>
            <button class="btn-act-edit" data-item='${htmlJson(it)}'>Sửa</button>
                        <button class="btn-act-toggle warn" data-id="${it.id}" data-next="${status === "Đang mở" ? "Kết thúc" : "Đang mở"}">
                            ${status === "Đang mở" ? "Đóng" : "Mở"}
            </button>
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
        tbody.querySelectorAll(".btn-act-toggle").forEach(btn => {
            btn.addEventListener("click", async () => {
                const id = Number(btn.getAttribute("data-id"));
                const next = btn.getAttribute("data-next");
                try { await apiSend(`/activities/${id}`, "PUT", { status: next }); await load(page); }
                catch { alert("Đổi trạng thái thất bại"); }
            });
        });
        tbody.querySelectorAll(".btn-act-del").forEach(btn => {
            btn.addEventListener("click", async () => {
                const id = Number(btn.getAttribute("data-id"));
                if (!confirm("Xoá hoạt động này?")) return;
                try { await apiSend(`/activities/${id}`, "DELETE"); await load(page); }
                catch { alert("Xoá thất bại"); }
            });
        });
    }

    function renderPagination(p, pages, total) {
        qs("#act_total_info") && (qs("#act_total_info").textContent = `Tổng: ${total} — Trang ${p}/${pages}`);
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
            qs("#act_form_title").textContent = "➕ Tạo hoạt động";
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
        sv("act_start", ""); sv("act_end", "");
        sv("act_reg_start", ""); sv("act_reg_end", "");
        sv("act_capacity", ""); sv("act_status_input", "Đang mở");
    }
    function fillForm(it) {
        sv("act_id", it.id);
        sv("act_title", it.title || "");
        sv("act_desc", it.description || "");
        sv("act_start", toInputDate(it.start_time));
        sv("act_end", toInputDate(it.end_time));
        sv("act_reg_start", toInputDate(it.reg_start));
        sv("act_reg_end", toInputDate(it.reg_end));
        sv("act_capacity", it.capacity ?? "");
        const status = it.status || "Đang mở";
        sv("act_status_input", status);
    }

    async function submitForm() {
        const mode = qs("#act_form_box")?.dataset.mode || "create";
        const id = gv("act_id");
        const payload = {
            title: gv("act_title").trim(),
            description: gv("act_desc").trim(),
            start_time: gv("act_start") || null,
            end_time: gv("act_end") || null,
            reg_start: gv("act_reg_start"),
            reg_end: gv("act_reg_end"),
            capacity: gv("act_capacity") ? Number(gv("act_capacity")) : null,
            status: qs("#act_status_input")?.value,
        };

        if (!payload.title || !payload.reg_start || !payload.reg_end) {
            sv("act_form_out", "Thiếu dữ liệu bắt buộc (title, reg_start, reg_end)");
            return;
        }

        try {
            if (mode === "create") await apiSend(`/activities`, "POST", payload);
            else await apiSend(`/activities/${id}`, "PUT", payload);
            sv("act_form_out", mode === "create" ? "Đã tạo hoạt động" : "Đã cập nhật");
            await load(page);
            setTimeout(closeForm, 300);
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
    function fmtDate(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        return d.toLocaleString("vi-VN", {
            year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
        }).replace(",", "");
    }
    function toInputLocal(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    // Dành cho input type="date"
    function toInputDate(v) {
        if (!v) return "";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    function statusClass(s) {
        switch (String(s).toUpperCase()) {
            case "ĐANG MỞ": return "badge-ok";
            case "KẾT THÚC": return "badge-danger";
            case "DRAFT": return "badge-warn"; // legacy fallback
            case "PUBLISHED": return "badge-ok"; // legacy fallback
            case "CLOSED": return "badge-danger"; // legacy fallback
            default: return "";
        }
    }
    function escapeHtml(str) {
        return String(str ?? "")
            .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
    }
    function htmlJson(obj) { return escapeHtml(JSON.stringify(obj)); }
    async function safeJson(res) { try { return await res.json(); } catch { return null; } }
})();
