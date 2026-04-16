// =============================================
//  PROJECT-DETAILS.JS
// =============================================

// ── Auth guard ────────────────────────────────
const currentUser = JSON.parse(localStorage.getItem("currentUser"));
if (!currentUser) {
    window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
    throw new Error("Chưa đăng nhập");
}

const urlParams     = new URLSearchParams(window.location.search);
const projectId     = urlParams.get("id");
const projectKey    = "projects";
const projectDataKey= "project_" + projectId;

/* ─────────────────────────────────────────────
   MIGRATION — Đồng bộ members[{userId,role}] vào key "projects"
   Chạy TRƯỚC khi đọc projects
   ───────────────────────────────────────────── */
(function migrateProjectMembers() {
    const raw = localStorage.getItem("projects");
    if (!raw) return;
    let list;
    try { list = JSON.parse(raw); } catch(e) { return; }
    if (!Array.isArray(list)) return;

    const needsFix = list.some(p => !p.members || p.members.length === 0);
    if (!needsFix) return;

    const users = JSON.parse(localStorage.getItem("users")) || [];
    const fixed = list.map(p => {
        if (p.members && p.members.length > 0) return p;
        const pd = JSON.parse(localStorage.getItem("project_" + p.id));
        if (!pd || !Array.isArray(pd.members) || pd.members.length === 0) return p;
        return {
            ...p,
            members: pd.members.map(m => ({
                userId: (users.find(u => u.email === m.email))?.id ?? m.id,
                role:   m.role
            }))
        };
    });

    localStorage.setItem("projects", JSON.stringify(fixed));

    Object.keys(localStorage)
        .filter(k => k.startsWith("projects_"))
        .forEach(key => {
            try {
                const arr = JSON.parse(localStorage.getItem(key));
                if (!Array.isArray(arr)) return;
                const fixedUser = arr.map(p => {
                    const updated = fixed.find(f => String(f.id) === String(p.id));
                    return updated ? { ...p, members: updated.members } : p;
                });
                localStorage.setItem(key, JSON.stringify(fixedUser));
            } catch(e) {}
        });

    console.log("✅ [migration] projects: members[] đã được đồng bộ {userId, role}");
})();

/* ─────────────────────────────────────────────
   MIGRATION — name → projectName (chạy trước khi đọc projects)
   ───────────────────────────────────────────── */
(function migrateProjectsSchema() {
    const raw = localStorage.getItem("projects");
    if (!raw) return;
    let list;
    try { list = JSON.parse(raw); } catch(e) { return; }
    if (!Array.isArray(list)) return;
    if (!list.some(p => "name" in p && !("projectName" in p))) return;

    const migrate = arr => arr.map(p => {
        if ("name" in p && !("projectName" in p)) {
            const { name, ...rest } = p;
            return { ...rest, projectName: name, members: rest.members || [] };
        }
        return "members" in p ? p : { ...p, members: [] };
    });

    localStorage.setItem("projects", JSON.stringify(migrate(list)));
    Object.keys(localStorage)
        .filter(k => k.startsWith("projects_"))
        .forEach(key => {
            try {
                const arr = JSON.parse(localStorage.getItem(key));
                if (Array.isArray(arr)) localStorage.setItem(key, JSON.stringify(migrate(arr)));
            } catch(e) {}
        });
    console.log("✅ [migration] projects: name → projectName");
})();

let projects    = JSON.parse(localStorage.getItem(projectKey)) || [];
let project     = projects.find(p => String(p.id) === String(projectId));
let projectData = JSON.parse(localStorage.getItem(projectDataKey)) || { members: [], tasks: [] };
let tasks       = projectData.tasks || [];
let selectedTaskId = null;

function saveProjectData() {
    // ✅ Lưu project_N — nguồn duy nhất, my-task.js đọc trực tiếp từ đây
    localStorage.setItem(projectDataKey, JSON.stringify(projectData));
}

/* ─────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────── */
function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g,"&amp;").replace(/</g,"&lt;")
        .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function showToast(msg, type) {
    if (window.showToast && window.showToast !== showToast) { window.showToast(msg, type); return; }
    // Fallback
    const e = document.getElementById("toastNotification");
    if (e) e.remove();
    const t = document.createElement("div");
    t.id = "toastNotification";
    t.style.cssText = "position:fixed;top:22px;right:22px;z-index:99999;background:#fff;border-left:4px solid " +
        ({error:"#fa5252",success:"#40c057",warning:"#fab005"}[type]||"#fa5252") +
        ";border-radius:10px;padding:14px 16px;min-width:300px;font-family:'Inter',sans-serif;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.1);";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
}

function showError(id, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent   = msg;
    el.style.display = "block";
}

function hideError(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = "none";
}

/* ─────────────────────────────────────────────
   THÔNG TIN DỰ ÁN
   ───────────────────────────────────────────── */
function renderProjectInfo() {
    if (project) {
        document.getElementById("projectName").innerText = project.projectName;
        document.getElementById("projectDesc").innerText = project.desc || "Chưa có mô tả";
    } else {
        document.getElementById("projectName").innerText = "Không tìm thấy dự án";
        document.getElementById("projectDesc").innerText = "";
    }
}

/* ─────────────────────────────────────────────
   THÀNH VIÊN — RENDER
   ───────────────────────────────────────────── */
const avatarColors = ["#4c6ef5","#7950f2","#e8a000","#e03131","#20c997","#fd7e14","#1098ad"];

function getInitials(name) {
    if (!name) return "?";
    return name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
}

function renderMembers() {
    const memberList = document.getElementById("memberList");
    const members    = projectData.members || [];

    if (members.length === 0) {
        memberList.innerHTML = `<p style="font-size:13px;color:#888;">Chưa có thành viên</p>`;
        return;
    }

    const MAX_SHOW = 2;
    const visible  = members.slice(0, MAX_SHOW);
    const hasMore  = members.length > MAX_SHOW;

    function memberCardHTML(m, idx) {
        const color    = avatarColors[idx % avatarColors.length];
        const initials = getInitials(m.name);
        return `
            <div class="member">
                <div class="avatar" style="background:${color}">${initials}</div>
                <div class="member-info">
                    <span>${escapeHtml(m.name)}</span>
                    <small>${escapeHtml(m.role || "Chưa có vai trò")}</small>
                </div>
            </div>`;
    }

    let html = visible.map((m, i) => memberCardHTML(m, i)).join("");
    if (hasMore) {
        html += `<div class="more-btn" onclick="openMemberListModal()" title="Xem tất cả thành viên">•••</div>`;
    }
    memberList.innerHTML = html;
}

/* ─────────────────────────────────────────────
   MODAL: DANH SÁCH THÀNH VIÊN
   ───────────────────────────────────────────── */
let memberEdits = [];

function openMemberListModal() {
    memberEdits = (projectData.members || []).map(m => ({ ...m }));
    renderMemberTable();
    document.getElementById("memberListModal").style.display = "flex";
}

function closeMemberListModal() {
    document.getElementById("memberListModal").style.display = "none";
}

function renderMemberTable() {
    const tbody = document.getElementById("memberTableBody");
    if (memberEdits.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#8993a4;padding:24px;">Chưa có thành viên nào</td></tr>`;
        return;
    }
    tbody.innerHTML = memberEdits.map((m, idx) => {
        const color    = avatarColors[idx % avatarColors.length];
        const initials = getInitials(m.name);
        return `
            <tr>
                <td>
                    <div class="member">
                        <div class="avatar avatar-sm" style="background:${color}">${initials}</div>
                        <div class="member-info">
                            <span>${escapeHtml(m.name)}</span>
                            <small>${escapeHtml(m.email || "Chưa có email")}</small>
                        </div>
                    </div>
                </td>
                <td>
                    <input class="role-input" type="text" value="${escapeHtml(m.role||"")}"
                        placeholder="Nhập vai trò..."
                        onchange="memberEdits[${idx}].role = this.value.trim()">
                </td>
                <td>
                    <button class="delete-member-btn" onclick="deleteMemberRow(${idx})" title="Xoá thành viên">🗑</button>
                </td>
            </tr>`;
    }).join("");
}

function deleteMemberRow(idx) {
    memberEdits.splice(idx, 1);
    renderMemberTable();
}

function saveMemberChanges() {
    // Validate: không cho lưu vai trò rỗng
    for (let i = 0; i < memberEdits.length; i++) {
        if (!memberEdits[i].role || memberEdits[i].role.trim() === "") {
            showToast("Vai trò của thành viên không được để trống", "warning");
            return;
        }
    }
    projectData.members = [...memberEdits];

    // ✅ Đồng bộ lại mảng members trong key "projects" (list tổng) theo schema { userId, role }
    const allProjects = JSON.parse(localStorage.getItem("projects")) || [];
    const projIdx     = allProjects.findIndex(p => String(p.id) === String(projectId));
    if (projIdx !== -1) {
        const users = JSON.parse(localStorage.getItem("users")) || [];
        allProjects[projIdx].members = projectData.members.map(m => ({
            userId: (users.find(u => u.email === m.email))?.id ?? m.id,
            role:   m.role
        }));
        localStorage.setItem("projects", JSON.stringify(allProjects));
    }

    saveProjectData();
    closeMemberListModal();
    renderMembers();
    showToast("Đã lưu danh sách thành viên!", "success");
}

/* ─────────────────────────────────────────────
   MODAL: THÊM THÀNH VIÊN MỚI
   ───────────────────────────────────────────── */
function openAddMemberModal() {
    document.getElementById("memberEmail").value = "";
    document.getElementById("memberRole").value  = "";
    hideError("errorMemberEmail");
    hideError("errorMemberRole");
    document.getElementById("memberEmail").style.borderColor = "";
    document.getElementById("memberRole").style.borderColor  = "";
    document.getElementById("addMemberModal").style.display  = "flex";
}

function closeAddMemberModal() {
    document.getElementById("addMemberModal").style.display = "none";
}

function validateMemberEmail() {
    const emailInput = document.getElementById("memberEmail");
    const emailVal   = emailInput.value.trim();

    if (!emailVal) {
        showError("errorMemberEmail", "Email không được để trống");
        emailInput.style.borderColor = "#e03131";
        return false;
    }

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(emailVal)) {
        showError("errorMemberEmail", "Email không đúng định dạng");
        emailInput.style.borderColor = "#e03131";
        return false;
    }

    const users = JSON.parse(localStorage.getItem("users")) || [];
    const found = users.find(u => u.email === emailVal);
    if (!found) {
        showError("errorMemberEmail", "Không tìm thấy tài khoản với email này");
        emailInput.style.borderColor = "#e03131";
        return false;
    }

    const alreadyAdded = (projectData.members || []).find(m => m.email === emailVal);
    if (alreadyAdded) {
        showError("errorMemberEmail", "Thành viên đã có trong dự án");
        emailInput.style.borderColor = "#e03131";
        return false;
    }

    hideError("errorMemberEmail");
    emailInput.style.borderColor = "#40c057";
    return found;
}

function saveNewMember() {
    if (!project) { showToast("Không tìm thấy dự án, vui lòng tải lại trang", "error"); return; }

    const roleVal   = document.getElementById("memberRole").value.trim();
    const foundUser = validateMemberEmail();
    let hasError    = false;

    if (!foundUser) hasError = true;

    if (!roleVal) {
        showError("errorMemberRole", "Vai trò không được để trống");
        document.getElementById("memberRole").style.borderColor = "#e03131";
        hasError = true;
    } else if (roleVal.length < 2 || roleVal.length > 50) {
        showError("errorMemberRole", "Vai trò phải từ 2 đến 50 ký tự");
        document.getElementById("memberRole").style.borderColor = "#e03131";
        hasError = true;
    } else {
        hideError("errorMemberRole");
        document.getElementById("memberRole").style.borderColor = "";
    }

    if (hasError) return;

    if (!projectData.members) projectData.members = [];
    projectData.members.push({
        id:       foundUser.email,
        name:     foundUser.fullName || foundUser.name || foundUser.username || foundUser.email,
        fullName: foundUser.fullName || foundUser.name || foundUser.username || foundUser.email,
        email:    foundUser.email,
        role:     roleVal
    });

    // ✅ Đồng bộ lại mảng members trong key "projects" (list tổng) theo schema { userId, role }
    const allProjects = JSON.parse(localStorage.getItem("projects")) || [];
    const projIdx     = allProjects.findIndex(p => String(p.id) === String(projectId));
    if (projIdx !== -1) {
        allProjects[projIdx].members = projectData.members.map(m => ({
            userId: (JSON.parse(localStorage.getItem("users")) || []).find(u => u.email === m.email)?.id ?? m.id,
            role:   m.role
        }));
        localStorage.setItem("projects", JSON.stringify(allProjects));
    }

    saveProjectData(); // ✅ bao gồm syncTasksToMyTaskKey()
    closeAddMemberModal();
    renderMembers();
    showToast("Đã thêm thành viên thành công!", "success");
}

// Realtime validate email khi nhập
document.addEventListener("DOMContentLoaded", function () {
    const emailEl = document.getElementById("memberEmail");
    if (emailEl) emailEl.addEventListener("input", function () {
        if (!this.value.trim()) { hideError("errorMemberEmail"); this.style.borderColor = ""; return; }
        validateMemberEmail();
    });
});

/* ─────────────────────────────────────────────
   TASK — CONSTANTS
   ───────────────────────────────────────────── */
// ✅ Schema mới — khớp với giá trị lưu trong localStorage
const STATUS_GROUPS = ["To do", "In progress", "Done"];
const STATUS_LABEL  = { "To do": "To Do", "In progress": "In Progress", "Done": "Done" };

const PRIORITY_CLASS = { "Thấp": "low", "Trung bình": "medium", "Cao": "high" };
const PRIORITY_LABEL = { "Thấp": "Thấp", "Trung bình": "Trung bình", "Cao": "Cao" };

const PROGRESS_CLASS = { "Đúng tiến độ": "doing", "Có rủi ro": "risk", "Trễ hạn": "late" };
const PROGRESS_LABEL = { "Đúng tiến độ": "Đúng tiến độ", "Có rủi ro": "Có rủi ro", "Trễ hạn": "Trễ hạn" };

function formatDate(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr + "T00:00:00");
    return String(d.getMonth()+1).padStart(2,"0") + " - " + String(d.getDate()).padStart(2,"0");
}

/* ─────────────────────────────────────────────
   TASK — RENDER
   ───────────────────────────────────────────── */
function renderTasks(list) {
    if (list === undefined) list = tasks;
    const tbody      = document.getElementById("taskTableBody");
    const emptyState = document.getElementById("emptyState");
    tbody.innerHTML  = "";

    if (list.length === 0) {
        document.getElementById("taskTable").style.display = "none";
        emptyState.style.display = "block";
        return;
    }

    document.getElementById("taskTable").style.display = "table";
    emptyState.style.display = "none";

    STATUS_GROUPS.forEach(status => {
        const groupTasks = list.filter(t => t.status === status);
        if (groupTasks.length === 0) return;

        const groupRow = document.createElement("tr");
        groupRow.classList.add("group");
        groupRow.dataset.status = status;
        groupRow.innerHTML = `<td colspan="7"><span class="arrow">▼</span> ${STATUS_LABEL[status]}</td>`;
        tbody.appendChild(groupRow);

        groupTasks.forEach(task => {
            const members        = projectData.members || [];
            const assigneeMember = members.find(m =>
                String(m.id) === String(task.assigneeId) || m.email === task.assigneeId
            );
            const assigneeName = assigneeMember
                ? (assigneeMember.fullName || assigneeMember.name || assigneeMember.email)
                : (function () {
                    const allUsers = JSON.parse(localStorage.getItem("users")) || [];
                    const u = allUsers.find(u => String(u.id) === String(task.assigneeId) || u.email === task.assigneeId);
                    return u ? (u.fullName || u.name || u.email) : "—";
                })();

            const row = document.createElement("tr");
            row.dataset.taskId = task.id;
            row.innerHTML = `
                <td>${escapeHtml(task.taskName)}</td>
                <td>${escapeHtml(assigneeName)}</td>
                <td><span class="tag ${PRIORITY_CLASS[task.priority]||""}">${PRIORITY_LABEL[task.priority]||task.priority}</span></td>
                <td class="date">${formatDate(task.asignDate)}</td>
                <td class="date">${formatDate(task.dueDate)}</td>
                <td><span class="status ${PROGRESS_CLASS[task.progress]||""}">${PROGRESS_LABEL[task.progress]||task.progress}</span></td>
                <td class="action">
                    <button class="edit"   onclick="openEditTaskModal(${task.id})">Sửa</button>
                    <button class="delete" onclick="openDeleteTaskModal(${task.id})">Xóa</button>
                </td>`;
            tbody.appendChild(row);
        });
    });

    attachGroupToggle();
}

/* ─────────────────────────────────────────────
   COLLAPSE NHÓM TASK
   ───────────────────────────────────────────── */
function attachGroupToggle() {
    document.querySelectorAll(".group").forEach(group => {
        group.addEventListener("click", () => {
            const arrow  = group.querySelector(".arrow");
            const isOpen = !group.classList.contains("collapsed");
            group.classList.toggle("collapsed");
            let next = group.nextElementSibling;
            while (next && !next.classList.contains("group")) {
                next.style.display = isOpen ? "none" : "table-row";
                next = next.nextElementSibling;
            }
            arrow.textContent = isOpen ? "▶" : "▼";
        });
    });
}

/* ─────────────────────────────────────────────
   TÌM KIẾM & SẮP XẾP TASK
   ───────────────────────────────────────────── */
function handleSearch() {
    const keyword  = document.getElementById("searchTask").value.toLowerCase().trim();
    const sorted   = getSortedTasks();
    const filtered = keyword
        ? sorted.filter(t => t.taskName.toLowerCase().includes(keyword))
        : sorted;
    renderTasks(filtered);
}

function handleSort() {
    const keyword = document.getElementById("searchTask") ? document.getElementById("searchTask").value.toLowerCase().trim() : "";
    const sorted  = getSortedTasks();
    const filtered = keyword
        ? sorted.filter(t => t.taskName.toLowerCase().includes(keyword))
        : sorted;
    renderTasks(filtered);
}

function getSortedTasks() {
    const sortVal = document.getElementById("sortSelect").value;
    const sorted  = [...tasks];
    if (sortVal === "date") {
        sorted.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    } else if (sortVal === "priority") {
        const order = { high: 0, medium: 1, low: 2 };
        sorted.sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3));
    }
    return sorted;
}

document.addEventListener("DOMContentLoaded", function () {
    const searchEl = document.getElementById("searchTask");
    const sortEl   = document.getElementById("sortSelect");
    if (searchEl) searchEl.addEventListener("input", handleSearch);
    if (sortEl)   sortEl.addEventListener("change", handleSort);
});

/* ─────────────────────────────────────────────
   MODAL TASK: THÊM / SỬA
   ───────────────────────────────────────────── */
function getTodayStr() {
    const d  = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + mm + "-" + dd;
}

function setDateConstraints(startValue) {
    if (startValue === undefined) startValue = "";
    const today      = getTodayStr();
    const startInput = document.getElementById("taskStartDate");
    const dueInput   = document.getElementById("taskDueDate");

    startInput.min = today;
    dueInput.min   = startValue || today;

    startInput.onchange = function () {
        dueInput.min = this.value || today;
        if (dueInput.value && dueInput.value < this.value) {
            dueInput.value = "";
            showToast("Hạn chót đã được reset vì nhỏ hơn ngày bắt đầu mới", "warning");
        }
    };
}

function populateAssigneeDropdown(selectedValue) {
    if (selectedValue === undefined) selectedValue = "";
    const members = projectData.members || [];
    const users   = JSON.parse(localStorage.getItem("users")) || [];
    const select  = document.getElementById("taskAssignee");
    select.innerHTML = '<option value="">-- Chọn người phụ trách --</option>';
    members.forEach(m => {
        const opt       = document.createElement("option");
        // ✅ Luôn dùng userId (số) — đồng bộ với schema my-task.js
        const user      = users.find(u => u.email === (m.email || m.id));
        opt.value       = user ? user.id : (m.email || m.id);
        opt.textContent = m.name + (m.role ? " (" + m.role + ")" : "");
        if (String(opt.value) === String(selectedValue)) opt.selected = true;
        select.appendChild(opt);
    });
}

function openAddTaskModal() {
    selectedTaskId = null;
    document.getElementById("taskModalTitle").innerText    = "Thêm Nhiệm Vụ";
    document.getElementById("taskName").value              = "";
    document.getElementById("taskName").style.borderColor = "";
    hideError("errorTaskName");
    populateAssigneeDropdown();
    document.getElementById("taskPriority").value  = "Thấp";
    document.getElementById("taskStartDate").value = "";
    document.getElementById("taskDueDate").value   = "";
    document.getElementById("taskStatus").value    = "To do";
    document.getElementById("taskProgress").value  = "Đúng tiến độ";
    setDateConstraints();
    document.getElementById("taskModal").style.display = "flex";
}

function openEditTaskModal(id) {
    selectedTaskId = id;
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    document.getElementById("taskModalTitle").innerText    = "Sửa Nhiệm Vụ";
    document.getElementById("taskName").value              = task.taskName;
    document.getElementById("taskName").style.borderColor = "";
    hideError("errorTaskName");
    populateAssigneeDropdown(task.assigneeId != null ? String(task.assigneeId) : "");
    document.getElementById("taskPriority").value  = task.priority  || "Thấp";
    document.getElementById("taskStartDate").value = task.asignDate || "";
    document.getElementById("taskDueDate").value   = task.dueDate   || "";
    document.getElementById("taskStatus").value    = task.status    || "To do";
    document.getElementById("taskProgress").value  = task.progress  || "Đúng tiến độ";
    setDateConstraints(task.asignDate || "");
    document.getElementById("taskModal").style.display = "flex";
}

function closeTaskModal() {
    document.getElementById("taskModal").style.display = "none";
}

function saveTask() {
    const taskName  = document.getElementById("taskName").value.trim();
    const asignDate = document.getElementById("taskStartDate").value;
    const dueDate   = document.getElementById("taskDueDate").value;
    const today     = getTodayStr();

    // --- Validate tên ---
    if (!taskName) {
        showError("errorTaskName", "Tên nhiệm vụ không được để trống");
        document.getElementById("taskName").style.borderColor = "#e03131";
        return;
    }
    if (taskName.length < 3 || taskName.length > 150) {
        showError("errorTaskName", "Tên nhiệm vụ phải từ 3 đến 150 ký tự");
        document.getElementById("taskName").style.borderColor = "#e03131";
        return;
    }
    const isDuplicate = tasks.some(t =>
        t.id !== selectedTaskId &&
        t.taskName.trim().toLowerCase() === taskName.toLowerCase()
    );
    if (isDuplicate) {
        showError("errorTaskName", "Tên nhiệm vụ đã tồn tại trong dự án");
        document.getElementById("taskName").style.borderColor = "#e03131";
        return;
    }
    hideError("errorTaskName");
    document.getElementById("taskName").style.borderColor = "";

    // --- Validate ngày ---
    if (!asignDate) {
        showToast("Ngày bắt đầu không được để trống", "warning");
        document.getElementById("taskStartDate").focus();
        return;
    }
    // Chỉ validate ngày bắt đầu >= hôm nay khi thêm mới
    if (selectedTaskId === null && asignDate < today) {
        showToast("Ngày bắt đầu phải lớn hơn hoặc bằng ngày hôm nay", "warning");
        document.getElementById("taskStartDate").focus();
        return;
    }
    if (!dueDate) {
        showToast("Hạn chót không được để trống", "warning");
        document.getElementById("taskDueDate").focus();
        return;
    }
    if (dueDate <= asignDate) {
        showToast("Hạn chót phải sau ngày bắt đầu", "error");
        document.getElementById("taskDueDate").focus();
        return;
    }

    // --- Validate người phụ trách ---
    const assigneeVal = document.getElementById("taskAssignee").value;
    if (!assigneeVal) {
        showToast("Vui lòng chọn người phụ trách", "warning");
        document.getElementById("taskAssignee").focus();
        return;
    }

    // ✅ Map giá trị cũ (low/todo/ontrack) → label mới (nếu HTML form vẫn dùng value cũ)
    const PRIORITY_MAP = { low: "Thấp", medium: "Trung bình", high: "Cao",
                           "Thấp": "Thấp", "Trung bình": "Trung bình", "Cao": "Cao" };
    const STATUS_MAP   = { todo: "To do", inprogress: "In progress", done: "Done",
                           "To do": "To do", "In progress": "In progress", "Done": "Done" };
    const PROGRESS_MAP = { ontrack: "Đúng tiến độ", risk: "Có rủi ro", late: "Trễ hạn",
                           "Đúng tiến độ": "Đúng tiến độ", "Có rủi ro": "Có rủi ro", "Trễ hạn": "Trễ hạn" };

    const taskData = {
        taskName,
        assigneeId: Number(assigneeVal) || assigneeVal, // ✅ userId số
        projectId:  Number(projectId),
        asignDate,
        dueDate,
        priority: PRIORITY_MAP[document.getElementById("taskPriority").value] || document.getElementById("taskPriority").value,
        progress: PROGRESS_MAP[document.getElementById("taskProgress").value] || document.getElementById("taskProgress").value,
        status:   STATUS_MAP[document.getElementById("taskStatus").value]     || document.getElementById("taskStatus").value,
    };

    // Đọc lại từ localStorage tránh stale data
    projectData = JSON.parse(localStorage.getItem(projectDataKey)) || { members: [], tasks: [] };

    if (selectedTaskId === null) {
        const maxId = (projectData.tasks || []).reduce((m, t) => Math.max(m, Number(t.id)||0), 0);
        taskData.id = maxId + 1;
        projectData.tasks.push(taskData);
        showToast("Thêm nhiệm vụ thành công!", "success");
    } else {
        const idx = (projectData.tasks || []).findIndex(t => t.id === selectedTaskId);
        if (idx !== -1) projectData.tasks[idx] = { ...projectData.tasks[idx], ...taskData };
        showToast("Cập nhật nhiệm vụ thành công!", "success");
    }

    saveProjectData(); // ✅ bao gồm syncTasksToMyTaskKey()
    tasks = projectData.tasks || [];

    closeTaskModal();
    renderTasks();
}

/* ─────────────────────────────────────────────
   MODAL XOÁ TASK
   ───────────────────────────────────────────── */
function openDeleteTaskModal(id) {
    selectedTaskId = id;
    document.getElementById("deleteTaskModal").style.display = "flex";
}

function closeDeleteTaskModal() {
    document.getElementById("deleteTaskModal").style.display = "none";
}

function confirmDeleteTask() {
    projectData = JSON.parse(localStorage.getItem(projectDataKey)) || { members: [], tasks: [] };
    projectData.tasks = (projectData.tasks || []).filter(t => t.id !== selectedTaskId);
    saveProjectData(); // ✅ bao gồm syncTasksToMyTaskKey()
    tasks = projectData.tasks;
    closeDeleteTaskModal();
    renderTasks();
    showToast("Đã xoá nhiệm vụ thành công!", "success");
}

/* ─────────────────────────────────────────────
   LOGOUT
   ───────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", function () {
    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", function (e) {
            e.preventDefault();
            localStorage.removeItem("currentUser");
            window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
        });
    }
});

/* ─────────────────────────────────────────────
   SEED DATA — đồng bộ với project-manager.js
   Chỉ chạy nếu chưa có "projects"
   Schema task: assigneeId=userId(số), priority/progress/status=label chuẩn
   ───────────────────────────────────────────── */
(function seedProjectDetailData() {
    if (localStorage.getItem("projects")) return;

    if (!localStorage.getItem("users")) {
        localStorage.setItem("users", JSON.stringify([
            { id: 1, username: "tvmptit0511", email: "tvmptit0511@gmail.com", fullName: "Nguyễn Văn Admin", role: "admin", password: "Admin@123" },
            { id: 2, username: "binh02",       email: "binh@gmail.com",        fullName: "Trần Thị Bình",    role: "user",  password: "User@123"  },
            { id: 3, username: "cuong03",      email: "cuong@gmail.com",       fullName: "Lê Văn Cường",     role: "user",  password: "User@123"  },
            { id: 4, username: "dung04",       email: "dung@gmail.com",        fullName: "Phạm Thị Dung",    role: "user",  password: "User@123"  },
            { id: 5, username: "em05",         email: "em@gmail.com",          fullName: "Hoàng Minh Em",    role: "user",  password: "User@123"  }
        ]));
    }

    const seedProjects = [
        {
            id: 1,
            projectName: "Website Thương Mại Điện Tử",
            desc: "Xây dựng nền tảng bán hàng online tích hợp thanh toán và quản lý kho hàng.",
            members: [
                { userId: 1, role: "Project Manager"    },
                { userId: 2, role: "Frontend Developer" },
                { userId: 3, role: "Backend Developer"  }
            ]
        },
        {
            id: 2,
            projectName: "Ứng Dụng Quản Lý Nhân Sự",
            desc: "Hệ thống quản lý chấm công, tính lương và đánh giá hiệu suất nhân viên.",
            members: [
                { userId: 1, role: "Project Manager" },
                { userId: 4, role: "QA Engineer"     },
                { userId: 5, role: "UI/UX Designer"  }
            ]
        },
        {
            id: 3,
            projectName: "Dashboard Phân Tích Dữ Liệu",
            desc: "Bảng điều khiển trực quan hiển thị KPI theo thời gian thực cho ban lãnh đạo.",
            members: [
                { userId: 1, role: "Project Manager"    },
                { userId: 2, role: "Frontend Developer" },
                { userId: 4, role: "QA Engineer"        }
            ]
        }
    ];
    localStorage.setItem("projects", JSON.stringify(seedProjects));
    // ✅ KHÔNG còn lưu projects_<username> hay tasks_<username>

    // project_N — members dùng email để nhận diện chi tiết, tasks dùng schema mới
    const p1 = {
        members: [
            { id: "tvmptit0511@gmail.com", name: "Nguyễn Văn Admin", fullName: "Nguyễn Văn Admin", email: "tvmptit0511@gmail.com", role: "Project Manager"    },
            { id: "binh@gmail.com",         name: "Trần Thị Bình",   fullName: "Trần Thị Bình",   email: "binh@gmail.com",         role: "Frontend Developer" },
            { id: "cuong@gmail.com",        name: "Lê Văn Cường",    fullName: "Lê Văn Cường",    email: "cuong@gmail.com",         role: "Backend Developer"  }
        ],
        tasks: [
            { id: 1,  taskName: "Thiết kế giao diện trang chủ",   assigneeId: 1, projectId: 1, priority: "Cao",        status: "In progress", progress: "Đúng tiến độ", asignDate: "2025-04-01", dueDate: "2025-05-15" },
            { id: 2,  taskName: "Xây dựng API giỏ hàng",          assigneeId: 3, projectId: 1, priority: "Cao",        status: "To do",       progress: "Đúng tiến độ", asignDate: "2025-04-05", dueDate: "2025-05-20" },
            { id: 3,  taskName: "Tích hợp cổng thanh toán VNPay", assigneeId: 3, projectId: 1, priority: "Trung bình", status: "To do",       progress: "Có rủi ro",    asignDate: "2025-04-10", dueDate: "2025-06-01" },
            { id: 4,  taskName: "Viết test case thanh toán",       assigneeId: 2, projectId: 1, priority: "Thấp",      status: "To do",       progress: "Đúng tiến độ", asignDate: "2025-04-15", dueDate: "2025-06-10" }
        ]
    };
    const p2 = {
        members: [
            { id: "tvmptit0511@gmail.com", name: "Nguyễn Văn Admin", fullName: "Nguyễn Văn Admin", email: "tvmptit0511@gmail.com", role: "Project Manager" },
            { id: "dung@gmail.com",         name: "Phạm Thị Dung",   fullName: "Phạm Thị Dung",   email: "dung@gmail.com",         role: "QA Engineer"     },
            { id: "em@gmail.com",           name: "Hoàng Minh Em",   fullName: "Hoàng Minh Em",   email: "em@gmail.com",           role: "UI/UX Designer"  }
        ],
        tasks: [
            { id: 5,  taskName: "Thiết kế module chấm công",           assigneeId: 1, projectId: 2, priority: "Cao",        status: "In progress", progress: "Đúng tiến độ", asignDate: "2025-04-02", dueDate: "2025-05-10" },
            { id: 6,  taskName: "Xây dựng báo cáo tính lương",         assigneeId: 4, projectId: 2, priority: "Trung bình", status: "To do",       progress: "Có rủi ro",    asignDate: "2025-04-08", dueDate: "2025-05-20" },
            { id: 7,  taskName: "Thiết kế UI form đánh giá nhân viên", assigneeId: 5, projectId: 2, priority: "Thấp",      status: "To do",       progress: "Đúng tiến độ", asignDate: "2025-04-10", dueDate: "2025-06-01" }
        ]
    };
    const p3 = {
        members: [
            { id: "tvmptit0511@gmail.com", name: "Nguyễn Văn Admin", fullName: "Nguyễn Văn Admin", email: "tvmptit0511@gmail.com", role: "Project Manager"    },
            { id: "binh@gmail.com",         name: "Trần Thị Bình",   fullName: "Trần Thị Bình",   email: "binh@gmail.com",         role: "Frontend Developer" },
            { id: "dung@gmail.com",         name: "Phạm Thị Dung",   fullName: "Phạm Thị Dung",   email: "dung@gmail.com",         role: "QA Engineer"        }
        ],
        tasks: [
            { id: 8,  taskName: "Phân tích yêu cầu KPI",            assigneeId: 1, projectId: 3, priority: "Cao",   status: "Done",        progress: "Đúng tiến độ", asignDate: "2025-03-20", dueDate: "2025-04-10" },
            { id: 9,  taskName: "Kết nối nguồn dữ liệu real-time",  assigneeId: 2, projectId: 3, priority: "Cao",   status: "In progress", progress: "Trễ hạn",      asignDate: "2025-04-01", dueDate: "2025-05-01" },
            { id: 10, taskName: "Viết tài liệu hướng dẫn sử dụng", assigneeId: 4, projectId: 3, priority: "Thấp",  status: "To do",       progress: "Đúng tiến độ", asignDate: "2025-04-15", dueDate: "2025-06-15" }
        ]
    };
    localStorage.setItem("project_1", JSON.stringify(p1));
    localStorage.setItem("project_2", JSON.stringify(p2));
    localStorage.setItem("project_3", JSON.stringify(p3));
    // ✅ KHÔNG lưu tasks_<username> — my-task.js đọc trực tiếp từ project_N

    console.log("✅ [project-details] Seed data khởi tạo thành công (schema mới)!");
})();

// Reload lại data sau seed
projects    = JSON.parse(localStorage.getItem(projectKey)) || [];
project     = projects.find(p => String(p.id) === String(projectId));
projectData = JSON.parse(localStorage.getItem(projectDataKey)) || { members: [], tasks: [] };
tasks       = projectData.tasks || [];

/* ─────────────────────────────────────────────
   INIT
   ───────────────────────────────────────────── */
renderProjectInfo();
renderMembers();
renderTasks();