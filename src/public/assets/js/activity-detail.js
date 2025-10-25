(function () {
    const API_BASE = (typeof window !== 'undefined' && window.API_BASE) ? window.API_BASE : '/api';
    const LIMIT = 20;
    let activityId = null;
    let page = 1; let status = '';
    let canAttend = true; // sẽ tính theo start_time

    document.addEventListener('DOMContentLoaded', init);

    async function init() {
        activityId = Number(new URLSearchParams(location.search).get('id')) || null;
        if (!activityId) { alert('Thiếu id hoạt động.'); location.href = 'admin.html'; return; }

        await guardAdmin();

        document.getElementById('filter_status')?.addEventListener('change', () => { status = gv('filter_status'); loadParticipants(1); });

        await loadActivity();
        await loadParticipants(1);
        bindTableActions();
    }

    async function guardAdmin() {
        try {
            const me = await apiGet('/auth/me');
            const role = String(me?.role || '').toUpperCase();
            const name = me?.username || me?.full_name || me?.email || 'user';
            const el = document.getElementById('me_info'); if (el) el.textContent = `${name} (${role})`;
            if (role !== 'ADMIN' && role !== 'TEACHER') { alert('Chỉ Giáo viên/Quản trị viên được xem'); location.href = 'login.html'; }
        } catch {
            location.href = 'login.html';
        }
    }

    async function loadActivity() {
        const a = await apiGet(`/activities/${activityId}`);
        setHTML('act_title', `${a.title || 'Hoạt động'} ${badge(a.status)}`);
        setHTML('act_desc', a.description || '');
        const meta = `${fmtDT(a.start_time)} → ${fmtDT(a.end_time)} • Sức chứa: ${a.capacity ?? 'Không giới hạn'}${a.location ? ` • ${escapeHtml(a.location)}` : ''}`;
        setHTML('act_meta', meta);

        // approved count
        await reloadApprovedCount(a.capacity);

        // Tính quyền điểm danh: chỉ khi đã tới giờ bắt đầu
        try {
            if (a.start_time) {
                const now = new Date();
                const start = new Date(a.start_time);
                canAttend = now >= start;
            } else { canAttend = true; }
        } catch { canAttend = true; }
    }

    async function loadParticipants(p = 1) {
        page = p;
        const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
        if (status) params.set('status', status);
        const data = await apiGet(`/activities/${activityId}/participants?${params.toString()}`);
        renderParticipants(data.items || [], data.page || 1, data.pages || 1, data.total || 0);
        bindTableActions();
    }

    function renderParticipants(items, p, pages, total) {
        const tb = document.getElementById('tb_participants');
        if (!items.length) { tb.innerHTML = `<tr><td colspan="6" class="muted">Chưa có người đăng ký</td></tr>`; }
        else {
            tb.innerHTML = items.map(r => {
                const att = r.attendance_status || '';
                return `<tr>
                        <td>${r.id}</td>
                        <td>${escapeHtml(r.username || '')}</td>
                        <td>${escapeHtml(r.full_name || '')}</td>
                        <td>${escapeHtml(r.email || '')}</td>
                        <td>${escapeHtml(regStatusVi(r.status))}</td>
                        <td>
                            <div class="row" style="gap:6px; align-items:center">
                                <select class="sel-att" data-uid="${r.user_id}" ${canAttend ? '' : 'disabled title="Chưa tới giờ bắt đầu"'}>
                                    <option value="" ${att === '' ? 'selected' : ''}>— Chưa điểm danh —</option>
                                    <option value="PRESENT" ${att === 'PRESENT' ? 'selected' : ''}>Có mặt</option>
                                    <option value="ABSENT" ${att === 'ABSENT' ? 'selected' : ''}>Vắng</option>
                                    <option value="LATE" ${att === 'LATE' ? 'selected' : ''}>Trễ</option>
                                </select>
                                <button class="small btn-save-att" data-uid="${r.user_id}" ${canAttend ? '' : 'disabled title="Chưa tới giờ bắt đầu"'}>Lưu</button>
                            </div>
                        </td>
                    </tr>`;
            }).join('');
        }
        const pg = document.getElementById('pager');
        pg.innerHTML = paginate(p, pages, (i) => `<button data-go="${i}" class="${i === p ? 'active' : ''}">${i}</button>`);
        pg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => loadParticipants(Number(b.getAttribute('data-go')))));
    }

    function bindTableActions() {
        const root = document.getElementById('tb_participants');
        if (!root) return;
        root.querySelectorAll('.btn-save-att').forEach(btn => {
            btn.onclick = async () => {
                const uid = Number(btn.getAttribute('data-uid'));
                const sel = root.querySelector(`.sel-att[data-uid="${uid}"]`);
                const val = sel?.value || '';
                if (!val) { alert('Vui lòng chọn trạng thái điểm danh'); return; }
                try {
                    await apiSend(`/activities/${activityId}/participants/${uid}/attendance`, 'PUT', { attendance_status: val, checked_at: new Date().toISOString() });
                    await loadParticipants(page);
                } catch (e) { alert(`Lưu điểm danh thất bại: ${e?.message || e}`); }
            };
        });
    }

    async function reloadApprovedCount(capacity) {
        try {
            const cnt = await apiGet(`/activities/${activityId}/participants/count`);
            const txt = `Đã duyệt: ${cnt.approved_count ?? 0}` + (capacity ? ` / ${capacity}` : '');
            document.getElementById('count_info').textContent = txt;
        } catch { }
    }

    // ==== Helpers ====
    function apiHeaders() { try { const t = localStorage.getItem('token'); return t ? { Authorization: `Bearer ${t}` } : {} } catch { return {} } }
    async function apiGet(path) { const res = await fetch(API_BASE + path, { headers: { 'Content-Type': 'application/json', ...apiHeaders() } }); const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j?.message || `HTTP ${res.status}`); return j; }
    async function apiSend(path, method, body) { const res = await fetch(API_BASE + path, { method, headers: { 'Content-Type': 'application/json', ...apiHeaders() }, body: body ? JSON.stringify(body) : undefined }); const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j?.message || `HTTP ${res.status}`); return j; }
    function gv(id) { return document.getElementById(id)?.value || ''; }
    function setHTML(id, html) { const el = document.getElementById(id); if (el) el.innerHTML = html; }
    function escapeHtml(s) { return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;'); }
    function badge(s) {
        if (!s) return '';
        const up = String(s).toUpperCase();
        // Map EN -> VI cho hiển thị
        const text = up === 'OPEN' ? 'Đang mở' : up === 'ONGOING' ? 'Đang diễn ra' : up === 'CLOSED' ? 'Kết thúc' : s;
        const cls = up === 'OPEN' ? 'badge-ok' : (up === 'CLOSED' ? 'badge-danger' : 'badge-warn');
        return `<span class="badge ${cls}" style="margin-left:6px">${text}</span>`;
    }
    function regStatusVi(s) { const up = String(s || '').toUpperCase(); if (up === 'APPROVED') return 'Đã duyệt'; if (up === 'PENDING') return 'Chờ duyệt'; if (up === 'CANCELED') return 'Đã hủy'; return s || ''; }
    function pad(n) { return String(n).padStart(2, '0'); }
    function fmtDT(v) { if (!v) return ''; const d = new Date(v); if (Number.isNaN(d.getTime())) return ''; return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
    function paginate(p, pages, renderBtn) { if (pages <= 1) return ''; const prev = Math.max(1, p - 1), next = Math.min(pages, p + 1); let html = ''; html += `<button data-go="1">&laquo;</button>`; html += `<button data-go="${prev}">&lsaquo;</button>`; for (let i = Math.max(1, p - 2); i <= Math.min(pages, p + 2); i++) { html += renderBtn(i); } html += `<button data-go="${next}">&rsaquo;</button>`; html += `<button data-go="${pages}">&raquo;</button>`; return html; }
    window.logout = function () { try { localStorage.removeItem('token'); } catch { } location.href = 'login.html'; }
})();

// Tạo helper options ngoài IIFE nếu cần dùng ở nơi khác
function options(arr, value) { return arr.map(v => `<option value="${v}" ${v === value ? 'selected' : ''}>${v}</option>`).join(''); }
