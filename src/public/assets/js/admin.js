// ====== Cấu hình API cơ bản ======
const API_BASE = (typeof window !== "undefined" && window.API_BASE) ? window.API_BASE : "";
const PAGE_LIMIT = 10;

// ====== Helper: Token & gọi API ======
function getToken() {
    try { return localStorage.getItem("token") || ""; } catch { return ""; }
}

async function api(path, opts = {}) {
    const token = getToken();
    const res = await fetch(API_BASE + path, {
        headers: {
            "Content-Type": "application/json",
            "Authorization": token ? `Bearer ${token}` : ""
        },
        ...opts
    });

    const raw = await res.text().catch(() => "");
    let data;
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { raw }; }

    if (!res.ok) {
        const msg = data?.message || data?.error || data?.detail || data?.raw || `HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        throw err;
    }
    return data ?? {};
}

// BỔ SUNG: Helper dịch vai trò
function getRoleDisplay(roleCode) {
    const role = String(roleCode).toUpperCase();
    switch (role) {
        case "ADMIN": return "Quản trị viên";
        case "TEACHER": return "Giáo viên";
        case "STUDENT": return "Sinh viên";
        default: return role || "NO_ROLE";
    }
}

// ====== Guard: chỉ ADMIN & TEACHER (block STUDENT) ======
async function guardAdmin() {
    try {
        const me = await api("/api/auth/me");
        const roleRaw = me?.role || me?.vai_tro?.ma || me?.vai_tro || "";
        const role = String(roleRaw).trim().toUpperCase();
        const meName = me?.username || me?.ten || me?.full_name || me?.fullName || "user";

        // START MODIFICATION: Dùng helper dịch vai trò
        const roleDisplay = getRoleDisplay(role);

        try { localStorage.setItem("me_role", role); } catch { }

        const el = document.getElementById("me_info");
        if (el) el.textContent = `${meName} (${roleDisplay})`; // Sử dụng roleDisplay

        if (role !== "ADMIN" && role !== "TEACHER") {
            alert("Bạn không có quyền truy cập trang này (chỉ Giáo viên/Quản trị viên).");
            location.href = "./403.html";
            return;
        }
    } catch (e) {
        console.error("guardAdmin error:", e);
        location.href = "./login.html";
    }
}

// ====== Đăng xuất ======
function logout() {
    try { localStorage.removeItem("token"); } catch { }
    location.href = "./login.html";
}

// ====== Ô tìm kiếm ======
const qEl = document.getElementById("q");
qEl?.addEventListener("keydown", (e) => { if (e.key === "Enter") loadUsers(1); });

// ====== Tải danh sách người dùng ======
async function loadUsers(page = 1) {
    const q = (qEl?.value || "").trim();
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) });
    // Sắp xếp ID tăng dần theo yêu cầu
    params.set('sort', 'id');
    params.set('order', 'ASC');
    if (q) params.set("q", q);

    try {
        const data = await api(`/api/users?${params.toString()}`);
        const pages = data?.total_pages ?? data?.pages ?? 1;
        renderUsers(data?.items || data?.rows || [], data?.page || page, pages, data?.total || data?.count || 0);
    } catch (e) {
        console.error("loadUsers error:", e);
        renderUsers([], 1, 1, 0);
        alert("Không tải được danh sách người dùng: " + (e?.message || ""));
    }
}

function renderUsers(items, page, pages, total) {
    const tbody = document.getElementById("tbody");
    const totalEl = document.getElementById("total_info");
    const pagination = document.getElementById("pagination");

    if (totalEl) totalEl.textContent = `Tổng: ${total} • Trang ${page}/${pages}`;
    if (!tbody) return;

    tbody.innerHTML = (items || []).map(u => {
        const roleRaw = u?.role || u?.vai_tro?.ma || u?.vai_tro || "";
        const role = String(roleRaw).toUpperCase();

        // START MODIFICATION: Dùng helper dịch vai trò
        const roleDisplay = getRoleDisplay(role);
        // END MODIFICATION

        return `
      <tr>
        <td>${u.id ?? ""}</td>
        <td>${u.username || u.ten_dang_nhap || ""}</td>
        <td>${u.full_name || u.ten || u.fullName || ""}</td>
        <td>${u.email || ""}</td>
        <td>${roleDisplay}</td> <td>
          <button type="button" class="small" onclick="editUser(${u.id})">Sửa</button>
          <button type="button" class="small warn" onclick="deleteUser(${u.id})">Xoá</button>
        </td>
      </tr>
    `;
    }).join("");

    if (pagination) {
        pagination.innerHTML = `
      <button ${page <= 1 ? "disabled" : ""} onclick="loadUsers(${page - 1})">← Trước</button>
      <span>Trang ${page}/${pages}</span>
      <button ${page >= pages ? "disabled" : ""} onclick="loadUsers(${page + 1})">Sau →</button>
    `;
    }
}

// ====== FORM: dùng chung cho Tạo + Sửa ======
function clearForm() {
    ["c_id", "c_username", "c_password", "c_fullname", "c_email"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "";
    });
    const roleSel = document.getElementById("c_role");
    // Giữ giá trị mặc định là STUDENT/Sinh viên
    if (roleSel) roleSel.value = "STUDENT";
    const out = document.getElementById("c_out");
    if (out) out.textContent = "";
}

// 🔓 Cho phép ADMIN sửa username/role khi edit
function setFormDisabledForEdit(isEdit) {
    const meRole = (localStorage.getItem("me_role") || "").toUpperCase();
    const canEditIdentity = isEdit && meRole === "ADMIN";

    const u = document.getElementById("c_username");
    const r = document.getElementById("c_role");

    if (u) u.disabled = isEdit ? !canEditIdentity : false;
    if (r) r.disabled = isEdit ? !canEditIdentity : false;

    const hint = document.getElementById("pwd_hint");
    if (hint) hint.textContent = isEdit ? "Gợi ý: để trống mật khẩu nếu không muốn đổi." : "";
}

function enterCreateMode() {
    const box = document.getElementById("create_box");
    if (box) box.dataset.mode = "create";
    const title = document.getElementById("form_title");
    const btn = document.getElementById("form_submit");
    if (title) title.textContent = "➕ Tạo người dùng";
    if (btn) btn.textContent = "Tạo";
    clearForm();
    setFormDisabledForEdit(false);
}

function enterEditMode(user) {
    const box = document.getElementById("create_box");
    if (box) box.dataset.mode = "edit";
    const title = document.getElementById("form_title");
    const btn = document.getElementById("form_submit");
    if (title) title.textContent = "✏️ Sửa người dùng";
    if (btn) btn.textContent = "Lưu";

    const idEl = document.getElementById("c_id");
    const uEl = document.getElementById("c_username");
    const nEl = document.getElementById("c_fullname");
    const eEl = document.getElementById("c_email");
    const pEl = document.getElementById("c_password");
    const roleEl = document.getElementById("c_role");

    if (idEl) idEl.value = user.id ?? "";
    if (uEl) uEl.value = user.username || user.ten_dang_nhap || "";
    if (nEl) nEl.value = user.full_name || user.ten || user.fullName || "";
    if (eEl) eEl.value = user.email || "";
    if (pEl) pEl.value = "";
    const roleRaw = user?.role || user?.vai_tro?.ma || user?.vai_tro || "STUDENT";
    // Cần gán giá trị tiếng Anh (ADMIN/TEACHER/STUDENT) vào dropdown
    if (roleEl) roleEl.value = String(roleRaw).toUpperCase();

    setFormDisabledForEdit(true);
}

window.showCreate = function showCreate() {
    enterCreateMode();
    const box = document.getElementById("create_box");
    box?.classList.remove("hidden");
    document.getElementById("c_username")?.focus();
    box?.scrollIntoView({ behavior: "smooth", block: "center" });
};

window.hideCreate = function hideCreate() {
    document.getElementById("create_box")?.classList.add("hidden");
    clearForm();
};

window.formSubmit = async function formSubmit() {
    const box = document.getElementById("create_box");
    const mode = box?.dataset.mode || "create";
    const out = document.getElementById("c_out");

    const id = (document.getElementById("c_id")?.value || "").trim();
    const username = (document.getElementById("c_username")?.value || "").trim();
    const password = (document.getElementById("c_password")?.value || "");
    const full_name = (document.getElementById("c_fullname")?.value || "").trim();
    const email = (document.getElementById("c_email")?.value || "").trim();
    // Giá trị này là tiếng Anh (ADMIN/TEACHER/STUDENT)
    const role = String(document.getElementById("c_role")?.value || "STUDENT").toUpperCase();

    if (out) out.textContent = "";

    if (mode === "create") {
        if (!username || !password || !full_name) {
            if (out) out.textContent = "Vui lòng nhập đủ username, password, họ tên.";
            return;
        }
        try {
            if (out) out.textContent = "Đang tạo…";
            const body = { username, password, full_name, role };
            if (email) body.email = email;
            await api("/api/users", { method: "POST", body: JSON.stringify(body) });
            if (out) out.textContent = "Đã tạo ✓";
            hideCreate();
            loadUsers(1);
        } catch (e) {
            console.error(e); if (out) out.textContent = "Lỗi tạo người dùng: " + (e?.message || "");
        }
        return;
    }

    if (!id) { if (out) out.textContent = "Thiếu ID người dùng."; return; }
    if (!full_name && !email && !password && !username && !role) {
        if (out) out.textContent = "Không có gì để cập nhật.";
        return;
    }
    try {
        if (out) out.textContent = "Đang lưu…";
        const body = {};
        const meRole = (localStorage.getItem("me_role") || "").toUpperCase();
        const canEditIdentity = meRole === "ADMIN";

        if (full_name) body.full_name = full_name;
        if (email) body.email = email;
        if (password) body.password = password;

        if (canEditIdentity) {
            if (username) body.username = username;
            if (role) body.role = role;
        }

        await api(`/api/users/${id}`, { method: "PUT", body: JSON.stringify(body) });
        if (out) out.textContent = "Đã lưu ✓";
        hideCreate();
        loadUsers(1);
    } catch (e) {
        console.error(e); if (out) out.textContent = "Lỗi lưu: " + (e?.message || "");
    }
};

window.createUser = function createUser() { return window.formSubmit(); };

window.editUser = async function editUser(id) {
    try {
        let cur = {};
        try { cur = await api(`/api/users/${id}`); } catch { }
        enterEditMode(cur.id ? cur : { id });
        const box = document.getElementById("create_box");
        box?.classList.remove("hidden");
        document.getElementById("c_fullname")?.focus();
        box?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {
        console.error(e); alert("Không mở được form sửa: " + (e?.message || ""));
    }
};

async function deleteUser(id) {
    if (!confirm("Xoá người dùng vĩnh viễn?")) return;
    try {
        await api(`/api/users/${id}`, { method: "DELETE" });
        loadUsers(1);
    } catch (e) {
        console.error(e); alert("Lỗi xoá người dùng: " + (e?.message || ""));
    }
}

// ====== KHỞI TẠO & CHUYỂN TAB (đã FIX) ======
(async function init() {
    await guardAdmin();
    loadUsers(1);
})();

document.addEventListener("DOMContentLoaded", () => {
    const tabBtns = document.querySelectorAll(".admin-tabs .tab");

    tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const tab = btn.getAttribute("data-tab");

            tabBtns.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");

            document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
            const map = { users: "panel-users", activity: "panel-activity" };
            document.getElementById(map[tab])?.classList.add("active");

            if (tab === "activity" && window.ActivityAdmin && !window.ActivityAdmin._inited) {
                window.ActivityAdmin.init();
            }
        });
    });

    const active = document.querySelector('.admin-tabs .tab.active')?.getAttribute('data-tab');
    if (active === "activity" && window.ActivityAdmin && !window.ActivityAdmin._inited) {
        window.ActivityAdmin.init();
    }

    // ✅ GẮN SỰ KIỆN PHẦN USERS
    document.getElementById("btn_user_search")?.addEventListener("click", () => loadUsers(1));
    document.getElementById("btn_user_create")?.addEventListener("click", showCreate);
    document.getElementById("form_submit")?.addEventListener("click", formSubmit);
    document.getElementById("btn_user_close")?.addEventListener("click", hideCreate);
    document.getElementById("q")?.addEventListener("keydown", (e) => { if (e.key === "Enter") loadUsers(1); });
});