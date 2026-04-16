// =============================================
//  MY-TASK.JS
//  Schema task (localStorage):
//    { id, taskName, assigneeId (userId số),
//      projectId, asignDate, dueDate,
//      priority: "Thấp"|"Trung bình"|"Cao",
//      progress: "Đúng tiến độ"|"Có rủi ro"|"Trễ hạn",
//      status:   "To do"|"In progress"|"Done" }
//  Nguồn dữ liệu duy nhất: "projects" + "project_N"
//  KHÔNG dùng projects_<username> / tasks_<username>
// =============================================

// ── Auth guard ────────────────────────────────
const currentUser = JSON.parse(localStorage.getItem("currentUser"));
if (!currentUser) {
    window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
    throw new Error("Chưa đăng nhập");
}

const MY_EMAIL = currentUser.email;

/* ─────────────────────────────────────────────
   MIGRATION — Chuyển data cũ sang schema mới
   · priority: low/medium/high → Thấp/Trung bình/Cao
   · progress: ontrack/risk/late → Đúng tiến độ/Có rủi ro/Trễ hạn
   · status: todo/inprogress/pending/done → To do/In progress/In progress/Done
   · assigneeId: email → userId (số)
   · Xóa các key cũ: projects_<username>, tasks_<username>
   ───────────────────────────────────────────── */
(function migrateToNewSchema() {
    const PRIORITY_MAP = { low: "Thấp", medium: "Trung bình", high: "Cao" };
    const PROGRESS_MAP = { ontrack: "Đúng tiến độ", risk: "Có rủi ro", late: "Trễ hạn" };
    const STATUS_MAP   = { todo: "To do", inprogress: "In progress", pending: "In progress", done: "Done" };

    const users    = JSON.parse(localStorage.getItem("users")) || [];
    let projects   = JSON.parse(localStorage.getItem("projects")) || [];
    let anyChanged = false;

    // Migrate name → projectName trong "projects"
    if (projects.some(p => "name" in p && !("projectName" in p))) {
        projects = projects.map(p => {
            if ("name" in p && !("projectName" in p)) {
                const { name, ...rest } = p;
                return { ...rest, projectName: name, members: rest.members || [] };
            }
            return "members" in p ? p : { ...p, members: [] };
        });
        localStorage.setItem("projects", JSON.stringify(projects));
        anyChanged = true;
    }

    // Migrate tasks trong mỗi project_N
    projects.forEach(p => {
        const key   = "project_" + p.id;
        const pData = JSON.parse(localStorage.getItem(key));
        if (!pData) return;

        let changed  = false;
        const newTasks = (pData.tasks || []).map(t => {
            let updated = { ...t };
            if (PRIORITY_MAP[t.priority]) { updated.priority = PRIORITY_MAP[t.priority]; changed = true; }
            if (PROGRESS_MAP[t.progress]) { updated.progress = PROGRESS_MAP[t.progress]; changed = true; }
            if (STATUS_MAP[t.status])     { updated.status   = STATUS_MAP[t.status];     changed = true; }
            // assigneeId: email → userId
            if (typeof t.assigneeId === "string" && t.assigneeId.includes("@")) {
                const u = users.find(u => u.email === t.assigneeId);
                if (u) { updated.assigneeId = u.id; changed = true; }
            }
            return updated;
        });

        if (changed) {
            pData.tasks = newTasks;
            localStorage.setItem(key, JSON.stringify(pData));
            anyChanged = true;
        }
    });

    // ✅ Xóa các key cũ không còn dùng
    Object.keys(localStorage)
        .filter(k => k.startsWith("projects_") || k.startsWith("tasks_"))
        .forEach(k => { localStorage.removeItem(k); anyChanged = true; });

    if (anyChanged) console.log("✅ [migration] my-task: schema mới + dọn key cũ hoàn tất");
})();

/* ─────────────────────────────────────────────
   STATE
   ───────────────────────────────────────────── */
let selectedTaskId      = null;
let collapsedGroups     = {};
let pendingStatusTaskId = null;

/* ─────────────────────────────────────────────
   SYNC: Kéo tasks được assign cho currentUser
   Nguồn duy nhất: "projects" + "project_N"
   Nhận diện assigneeId: userId (số) hoặc email (fallback)
   ───────────────────────────────────────────── */
function syncMyTasks() {
    const allProjects = JSON.parse(localStorage.getItem("projects")) || [];
    const users       = JSON.parse(localStorage.getItem("users")) || [];
    const me          = users.find(u => u.email === MY_EMAIL);
    const myUserId    = me ? me.id : null;

    const myTasks = [];

    allProjects.forEach(proj => {
        const projData = JSON.parse(localStorage.getItem("project_" + proj.id));
        if (!projData) return;

        (projData.tasks || []).forEach(t => {
            const aid = t.assigneeId;
            const isMe = (myUserId !== null && (Number(aid) === myUserId || String(aid) === String(myUserId)))
                      || (typeof aid === "string" && aid === MY_EMAIL);
            if (!isMe) return;

            myTasks.push({
                id:              t.id,
                taskName:        t.taskName || t.name || "(Không tên)",
                projectId:       t.projectId || proj.id,
                priority:        t.priority  || "Thấp",
                status:          t.status    || "To do",
                progress:        t.progress  || "Đúng tiến độ",
                startDate:       t.asignDate || t.startDate || "",
                deadline:        t.dueDate   || t.deadline  || "",
                assigneeId:      t.assigneeId,
                _projectDataKey: "project_" + proj.id,
            });
        });
    });

    return myTasks;
}

let tasks = syncMyTasks();

/* ─────────────────────────────────────────────
   CONSTANTS — giá trị & label & class badge
   ───────────────────────────────────────────── */
const PRIORITY_VALUES = ["Thấp", "Trung bình", "Cao"];
const PRIORITY_LABEL  = { "Thấp": "Thấp", "Trung bình": "Trung bình", "Cao": "Cao" };
const PRIORITY_CLASS  = { "Thấp": "badge-low", "Trung bình": "badge-medium", "Cao": "badge-high" };

const STATUS_VALUES   = ["To do", "In progress", "Done"];
const STATUS_LABEL    = { "To do": "To do", "In progress": "In progress", "Done": "Done" };
const STATUS_CLASS    = { "To do": "badge-pending", "In progress": "badge-in-progress", "Done": "badge-done" };

const PROGRESS_VALUES = ["Đúng tiến độ", "Có rủi ro", "Trễ hạn"];
const PROGRESS_LABEL  = { "Đúng tiến độ": "Đúng tiến độ", "Có rủi ro": "Có rủi ro", "Trễ hạn": "Trễ hạn" };
const PROGRESS_CLASS  = { "Đúng tiến độ": "badge-on-track", "Có rủi ro": "badge-at-risk", "Trễ hạn": "badge-delayed" };

/* ─────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────── */
function getProjectName(id) {
    const allProjects = JSON.parse(localStorage.getItem("projects")) || [];
    const found       = allProjects.find(p => String(p.id) === String(id));
    return found ? (found.projectName || found.name || "Không rõ") : "Không rõ";
}

function formatDate(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr + "T00:00:00");
    return String(d.getDate()).padStart(2,"0") + "/" +
           String(d.getMonth()+1).padStart(2,"0") + "/" +
           d.getFullYear();
}

function isOverdue(dateStr) {
    if (!dateStr) return false;
    const today = new Date(); today.setHours(0,0,0,0);
    return new Date(dateStr + "T00:00:00") < today;
}

function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function getTodayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
}

/* ─────────────────────────────────────────────
   TOAST
   ───────────────────────────────────────────── */
function showToast(msg, type) {
    if (window.showToast && window.showToast !== showToast) { window.showToast(msg, type); return; }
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

/* ─────────────────────────────────────────────
   FILTER & SORT
   ───────────────────────────────────────────── */
function filteredTasks() {
    const kw   = document.getElementById("searchInput").value.toLowerCase().trim();
    const sort = document.getElementById("sortSelect").value;
    let list   = kw
        ? tasks.filter(t => t.taskName.toLowerCase().includes(kw) || getProjectName(t.projectId).toLowerCase().includes(kw))
        : [...tasks];

    if (sort === "priority-asc")  list.sort((a,b) => PRIORITY_VALUES.indexOf(a.priority) - PRIORITY_VALUES.indexOf(b.priority));
    if (sort === "priority-desc") list.sort((a,b) => PRIORITY_VALUES.indexOf(b.priority) - PRIORITY_VALUES.indexOf(a.priority));
    if (sort === "status")        list.sort((a,b) => STATUS_VALUES.indexOf(a.status)     - STATUS_VALUES.indexOf(b.status));
    if (sort === "deadline")      list.sort((a,b) => new Date(a.deadline) - new Date(b.deadline));
    if (sort === "progress")      list.sort((a,b) => PROGRESS_VALUES.indexOf(a.progress) - PROGRESS_VALUES.indexOf(b.progress));

    return list;
}

/* ─────────────────────────────────────────────
   RENDER TABLE
   ───────────────────────────────────────────── */
function renderTasks() {
    const tbody = document.getElementById("taskTableBody");
    const empty = document.getElementById("emptyState");
    tbody.innerHTML = "";

    const list = filteredTasks();

    if (!list.length) {
        empty.style.display = "flex";
        return;
    }
    empty.style.display = "none";

    const grouped = {};
    list.forEach(t => {
        const key = String(t.projectId || "none");
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(t);
    });

    const fragment = document.createDocumentFragment();

    Object.entries(grouped).forEach(([projId, taskList]) => {
        const collapsed = !!collapsedGroups[projId];
        const projName  = getProjectName(projId);

        const groupRow = document.createElement("tr");
        groupRow.classList.add("group-row");
        groupRow.dataset.group = projId;
        groupRow.innerHTML = `
            <td colspan="7">
                <span class="group-toggle" style="transform:${collapsed?"rotate(-90deg)":"rotate(0deg)"}">▼</span>
                ${escapeHtml(projName)}
                <span style="color:var(--text-muted);font-weight:400;font-size:12px;margin-left:8px">(${taskList.length} nhiệm vụ)</span>
            </td>`;
        groupRow.addEventListener("click", () => toggleGroup(projId));
        fragment.appendChild(groupRow);

        taskList.forEach(task => {
            const tr = document.createElement("tr");
            tr.classList.add("task-row");
            if (collapsed) tr.classList.add("hidden");
            tr.dataset.taskId = task.id;

            const overdueClass = isOverdue(task.deadline) ? "date-overdue" : "";
            tr.innerHTML = `
                <td class="task-name">${escapeHtml(task.taskName)}</td>
                <td><span class="badge ${PRIORITY_CLASS[task.priority]||""}">${PRIORITY_LABEL[task.priority]||task.priority}</span></td>
                <td>
                    <div class="status-cell">
                        <span class="badge ${STATUS_CLASS[task.status]||""}">${STATUS_LABEL[task.status]||task.status}</span>
                        <span class="status-edit-icon" title="Đổi trạng thái" onclick="openStatusModal(${task.id})">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </span>
                    </div>
                </td>
                <td><span class="date-cell">${formatDate(task.startDate)}</span></td>
                <td><span class="date-cell ${overdueClass}">${formatDate(task.deadline)}</span></td>
                <td><span class="badge ${PROGRESS_CLASS[task.progress]||""}">${PROGRESS_LABEL[task.progress]||task.progress}</span></td>
                <td>
                    <div class="action-cell">
                        <button class="btn btn-edit"      onclick="openEditModal(${task.id})">Sửa</button>
                        <button class="btn btn-delete-sm" onclick="openDeleteModal(${task.id})">Xóa</button>
                    </div>
                </td>`;
            fragment.appendChild(tr);
        });
    });

    tbody.appendChild(fragment);
}

function toggleGroup(projectId) {
    collapsedGroups[projectId] = !collapsedGroups[projectId];
    renderTasks();
}

/* ─────────────────────────────────────────────
   MODAL ĐỔI TRẠNG THÁI — To do ↔ In progress
   ───────────────────────────────────────────── */
function openStatusModal(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    if (task.status === "Done") {
        showToast("Trạng thái \"Done\" không thể thay đổi tại đây", "warning");
        return;
    }

    pendingStatusTaskId = id;
    const newStatus = task.status === "To do" ? "In progress" : "To do";

    document.getElementById("statusModalCurrentLabel").textContent = STATUS_LABEL[task.status] || task.status;
    document.getElementById("statusModalNewLabel").textContent     = STATUS_LABEL[newStatus]   || newStatus;
    document.getElementById("statusModal").style.display = "flex";
}

function closeStatusModal() {
    document.getElementById("statusModal").style.display = "none";
    pendingStatusTaskId = null;
}

function confirmStatusChange() {
    const task = tasks.find(t => t.id === pendingStatusTaskId);
    if (!task) { closeStatusModal(); return; }

    const newStatus = task.status === "To do" ? "In progress" : "To do";

    // ✅ Write-back thẳng vào project_N
    const projData = JSON.parse(localStorage.getItem(task._projectDataKey));
    if (projData) {
        const idx = (projData.tasks || []).findIndex(t => t.id === task.id);
        if (idx !== -1) {
            projData.tasks[idx].status = newStatus;
            localStorage.setItem(task._projectDataKey, JSON.stringify(projData));
        }
    }

    tasks = syncMyTasks();
    closeStatusModal();
    renderTasks();
    showToast("Đã chuyển sang \"" + newStatus + "\"", "success");
}

/* ─────────────────────────────────────────────
   POPULATE DROPDOWNS
   ───────────────────────────────────────────── */
function populateProjects() {
    const allProjects = JSON.parse(localStorage.getItem("projects")) || [];
    const sel         = document.getElementById("taskProject");
    const fragment    = document.createDocumentFragment();
    const defOpt      = document.createElement("option");
    defOpt.value = ""; defOpt.textContent = "-- Chọn dự án --";
    fragment.appendChild(defOpt);
    allProjects.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id; opt.textContent = p.projectName || p.name;
        fragment.appendChild(opt);
    });
    sel.innerHTML = "";
    sel.appendChild(fragment);
}

function populateSelect(elId, values) {
    const sel = document.getElementById(elId);
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">-- Chọn --</option>';
    values.forEach(v => {
        const opt = document.createElement("option");
        opt.value = v; opt.textContent = v;
        if (v === current) opt.selected = true;
        sel.appendChild(opt);
    });
}

/* ─────────────────────────────────────────────
   MODAL: THÊM / SỬA
   ───────────────────────────────────────────── */
function setDateConstraints(startValue) {
    if (startValue === undefined) startValue = "";
    const today         = getTodayStr();
    const startInput    = document.getElementById("taskStartDate");
    const deadlineInput = document.getElementById("taskDeadline");

    startInput.min    = today;
    deadlineInput.min = startValue || today;

    startInput.onchange = function () {
        deadlineInput.min = this.value || today;
        if (deadlineInput.value && deadlineInput.value < this.value) {
            deadlineInput.value = "";
            showToast("Hạn chót đã được reset vì nhỏ hơn ngày bắt đầu mới", "warning");
        }
    };
}

function openAddModal() {
    selectedTaskId = null;
    document.getElementById("modalTitle").textContent = "Thêm Nhiệm Vụ";
    clearForm();
    populateProjects();
    populateSelect("taskPriority", PRIORITY_VALUES);
    populateSelect("taskStatus",   STATUS_VALUES);
    populateSelect("taskProgress", PROGRESS_VALUES);
    setDateConstraints();
    document.getElementById("taskModal").style.display = "flex";
}

function openEditModal(id) {
    selectedTaskId = id;
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    document.getElementById("modalTitle").textContent = "Sửa Nhiệm Vụ";
    populateProjects();
    populateSelect("taskPriority", PRIORITY_VALUES);
    populateSelect("taskStatus",   STATUS_VALUES);
    populateSelect("taskProgress", PROGRESS_VALUES);
    document.getElementById("taskName").value      = task.taskName;
    document.getElementById("taskProject").value   = task.projectId;
    document.getElementById("taskPriority").value  = task.priority;
    document.getElementById("taskStatus").value    = task.status;
    document.getElementById("taskProgress").value  = task.progress;
    document.getElementById("taskStartDate").value = task.startDate;
    document.getElementById("taskDeadline").value  = task.deadline;
    clearErrors();
    setDateConstraints(task.startDate);
    document.getElementById("taskModal").style.display = "flex";
}

function closeTaskModal() {
    document.getElementById("taskModal").style.display = "none";
    clearForm();
}

function clearForm() {
    ["taskName","taskProject","taskPriority","taskStatus","taskProgress","taskStartDate","taskDeadline"]
        .forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; });
    clearErrors();
}

function clearErrors() {
    document.querySelectorAll(".form-control.error").forEach(el => el.classList.remove("error"));
}

function setError(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add("error");
    el.focus();
}

/* ─────────────────────────────────────────────
   SAVE TASK — ghi thẳng vào project_N
   Schema: priority/progress/status = label tiếng Việt/chuẩn
           assigneeId = userId (số)
   ───────────────────────────────────────────── */
function saveTask() {
    clearErrors();

    const name      = document.getElementById("taskName").value.trim();
    const projectId = document.getElementById("taskProject").value;
    const priority  = document.getElementById("taskPriority").value;
    const status    = document.getElementById("taskStatus").value;
    const progress  = document.getElementById("taskProgress").value;
    const startDate = document.getElementById("taskStartDate").value;
    const deadline  = document.getElementById("taskDeadline").value;
    const today     = getTodayStr();

    if (!name)      { showToast("Tên nhiệm vụ không được để trống", "warning"); setError("taskName"); return; }
    if (name.length < 3 || name.length > 150) { showToast("Tên nhiệm vụ phải từ 3 đến 150 ký tự", "warning"); setError("taskName"); return; }
    if (!projectId) { showToast("Vui lòng chọn dự án", "warning"); setError("taskProject"); return; }
    if (!priority)  { showToast("Vui lòng chọn độ ưu tiên", "warning"); setError("taskPriority"); return; }
    if (!status)    { showToast("Vui lòng chọn trạng thái", "warning"); setError("taskStatus"); return; }
    if (!progress)  { showToast("Vui lòng chọn tiến độ", "warning"); setError("taskProgress"); return; }
    if (!startDate) { showToast("Vui lòng chọn ngày bắt đầu", "warning"); setError("taskStartDate"); return; }
    if (selectedTaskId === null && startDate < today) {
        showToast("Ngày bắt đầu phải lớn hơn hoặc bằng ngày hôm nay", "warning");
        setError("taskStartDate"); return;
    }
    if (!deadline)             { showToast("Vui lòng chọn hạn chót", "warning"); setError("taskDeadline"); return; }
    if (deadline <= startDate) { showToast("Hạn chót phải sau ngày bắt đầu", "error"); setError("taskDeadline"); return; }

    const projDataKey = "project_" + projectId;
    let projData      = JSON.parse(localStorage.getItem(projDataKey)) || { members: [], tasks: [] };

    // assigneeId = userId (số)
    const users    = JSON.parse(localStorage.getItem("users")) || [];
    const me       = users.find(u => u.email === MY_EMAIL);
    const myUserId = me ? me.id : MY_EMAIL;

    // Đảm bảo currentUser có trong members của project_N
    let memberEntry = (projData.members || []).find(m => m.email === MY_EMAIL);
    if (!memberEntry) {
        memberEntry = {
            id:       MY_EMAIL,
            name:     me ? (me.fullName || me.username || MY_EMAIL) : MY_EMAIL,
            fullName: me ? (me.fullName || me.username || MY_EMAIL) : MY_EMAIL,
            email:    MY_EMAIL,
            role:     currentUser.role === "admin" ? "Project Manager" : "Member",
        };
        if (!projData.members) projData.members = [];
        projData.members.push(memberEntry);
    }

    if (selectedTaskId === null) {
        // Kiểm tra trùng tên
        const isDup = (projData.tasks || []).some(t =>
            (t.taskName || "").trim().toLowerCase() === name.toLowerCase()
        );
        if (isDup) { showToast("Tên nhiệm vụ đã tồn tại trong dự án này", "error"); setError("taskName"); return; }

        // ID toàn cục không trùng
        const allProjIds = (JSON.parse(localStorage.getItem("projects")) || []).map(p => p.id);
        let globalMaxId  = 0;
        allProjIds.forEach(pid => {
            const pd = JSON.parse(localStorage.getItem("project_" + pid));
            if (!pd) return;
            (pd.tasks || []).forEach(t => { globalMaxId = Math.max(globalMaxId, Number(t.id) || 0); });
        });

        projData.tasks.push({
            id:         globalMaxId + 1,
            taskName:   name,
            projectId:  Number(projectId),
            assigneeId: myUserId,   // ✅ userId số
            asignDate:  startDate,
            dueDate:    deadline,
            priority,               // ✅ "Thấp" / "Trung bình" / "Cao"
            progress,               // ✅ "Đúng tiến độ" / "Có rủi ro" / "Trễ hạn"
            status,                 // ✅ "To do" / "In progress" / "Done"
        });
        showToast("Thêm nhiệm vụ thành công!", "success");

    } else {
        const rawTask = tasks.find(t => t.id === selectedTaskId);
        if (!rawTask) { showToast("Không tìm thấy nhiệm vụ cần sửa", "error"); return; }

        const isDup = (projData.tasks || []).some(t =>
            t.id !== rawTask.id &&
            (t.taskName || "").trim().toLowerCase() === name.toLowerCase()
        );
        if (isDup) { showToast("Tên nhiệm vụ đã tồn tại trong dự án này", "error"); setError("taskName"); return; }

        const idx = (projData.tasks || []).findIndex(t => t.id === rawTask.id);
        if (idx !== -1) {
            projData.tasks[idx] = {
                ...projData.tasks[idx],
                taskName:  name,
                projectId: Number(projectId),
                asignDate: startDate,
                dueDate:   deadline,
                priority,  // ✅ label chuẩn
                progress,  // ✅ label chuẩn
                status,    // ✅ label chuẩn
            };
        }
        showToast("Cập nhật nhiệm vụ thành công!", "success");
    }

    // ✅ Lưu vào project_N — nguồn duy nhất
    localStorage.setItem(projDataKey, JSON.stringify(projData));
    tasks = syncMyTasks();
    closeTaskModal();
    renderTasks();
}

/* ─────────────────────────────────────────────
   MODAL: XOÁ
   ───────────────────────────────────────────── */
function openDeleteModal(id) {
    selectedTaskId = id;
    const task = tasks.find(t => t.id === id);
    document.getElementById("deleteTaskName").textContent = task ? ("\"" + task.taskName + "\"") : "";
    document.getElementById("deleteModal").style.display = "flex";
}

function closeDeleteModal() {
    document.getElementById("deleteModal").style.display = "none";
    selectedTaskId = null;
}

function confirmDelete() {
    if (selectedTaskId === null) { closeDeleteModal(); return; }

    const rawTask = tasks.find(t => t.id === selectedTaskId);
    if (rawTask) {
        const projDataKey = "project_" + rawTask.projectId;
        const projData    = JSON.parse(localStorage.getItem(projDataKey));
        if (projData) {
            projData.tasks = (projData.tasks || []).filter(t => t.id !== rawTask.id);
            localStorage.setItem(projDataKey, JSON.stringify(projData));
        }
    }

    tasks = syncMyTasks();
    closeDeleteModal();
    renderTasks();
    showToast("Đã xoá nhiệm vụ thành công", "success");
}

/* ─────────────────────────────────────────────
   EVENT LISTENERS
   ───────────────────────────────────────────── */
document.getElementById("addTaskBtn").addEventListener("click", openAddModal);
document.getElementById("searchInput").addEventListener("input", renderTasks);
document.getElementById("sortSelect").addEventListener("change", renderTasks);

document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("currentUser");
    window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
});

document.getElementById("taskModal").addEventListener("click", function(e) {
    if (e.target === this) closeTaskModal();
});
document.getElementById("deleteModal").addEventListener("click", function(e) {
    if (e.target === this) closeDeleteModal();
});
document.getElementById("statusModal").addEventListener("click", function(e) {
    if (e.target === this) closeStatusModal();
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeTaskModal(); closeDeleteModal(); closeStatusModal(); }
});

document.querySelectorAll(".form-control").forEach(el => {
    el.addEventListener("input",  () => el.classList.remove("error"));
    el.addEventListener("change", () => el.classList.remove("error"));
});

/* ─────────────────────────────────────────────
   INIT
   ───────────────────────────────────────────── */
populateProjects();
populateSelect("taskPriority", PRIORITY_VALUES);
populateSelect("taskStatus",   STATUS_VALUES);
populateSelect("taskProgress", PROGRESS_VALUES);
renderTasks();