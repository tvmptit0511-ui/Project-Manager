// =============================================
//  PROJECT-MANAGER.JS
// =============================================

// ── Auth guard ────────────────────────────────
const currentUser = JSON.parse(localStorage.getItem("currentUser"));
if (!currentUser) {
    window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
    throw new Error("Chưa đăng nhập");
}

// ── RBAC ──────────────────────────────────────
const isAdmin = currentUser.role === "admin";

// ── DOM refs ──────────────────────────────────
const projectListEl = document.getElementById("projectList");
const addBtn        = document.getElementById("addProjectBtn");
const searchInput   = document.getElementById("searchInput");

// ── Pagination state ──────────────────────────
let currentPage = 1;
const rowsPerPage = 5;

/* ─────────────────────────────────────────────
   MIGRATION — Đồng bộ members[{userId,role}] vào key "projects"
   Chạy TRƯỚC khi đọc biến projects
   Nếu project nào có members:[] rỗng mà project_N có member thật → điền lại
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

    // Đồng bộ luôn projects_<username>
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
   MIGRATION — name → projectName (data cũ trong localStorage)
   Chạy TRƯỚC khi đọc biến projects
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

// ── Data (đọc SAU migration) ───────────────────
const projectKey = "projects";
let projects = JSON.parse(localStorage.getItem(projectKey)) || [];

// ── Modal & selection state ───────────────────
const projectModal = document.getElementById("projectModal");
const deleteModal  = document.getElementById("deleteModal");
let selectedProjectId = null;

/* ─────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────── */
function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g,"&amp;").replace(/</g,"&lt;")
        .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

/* ─────────────────────────────────────────────
   RBAC — Lọc projects hiển thị theo role
   - admin: tất cả projects
   - user : chỉ những project mà user là thành viên
   ───────────────────────────────────────────── */
function getVisibleProjects() {
    if (isAdmin) return [...projects];

    return projects.filter(p => {
        const pData = JSON.parse(localStorage.getItem("project_" + p.id));
        if (!pData) return false;
        const members = pData.members || [];
        return members.some(m => m.email === currentUser.email);
    });
}

/* ─────────────────────────────────────────────
   INIT UI theo role
   ───────────────────────────────────────────── */
function initRoleUI() {
    // Ẩn nút Thêm dự án với user thường
    if (addBtn) addBtn.style.display = isAdmin ? "" : "none";

    const visibleProjects = getVisibleProjects();

    if (!isAdmin && visibleProjects.length === 0) {
        renderAccessDenied();
        return;
    }

    renderProjects(filteredProjects());
}

/* ─────────────────────────────────────────────
   RENDER: Access Denied (user không có project nào)
   ───────────────────────────────────────────── */
function renderAccessDenied() {
    projectListEl.innerHTML = "";
    const tableWrapper = projectListEl.closest("table") || projectListEl.parentElement;

    const overlay = document.createElement("div");
    overlay.id    = "accessDeniedOverlay";
    overlay.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;padding:60px 24px;gap:16px;text-align:center;";
    overlay.innerHTML = `
        <div style="width:72px;height:72px;background:#fff3f3;border-radius:50%;display:flex;align-items:center;justify-content:center;margin-bottom:8px;">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fa5252" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
        </div>
        <h3 style="margin:0;font-size:18px;font-weight:700;color:#212529;">Bạn chưa có dự án nào</h3>
        <p style="margin:0;font-size:14px;color:#868e96;max-width:340px;line-height:1.6;">
            Tài khoản <strong>${escapeHtml(currentUser.email)}</strong> chưa được thêm vào bất kỳ dự án nào.<br>
            Vui lòng liên hệ quản trị viên để được thêm vào dự án.
        </p>
    `;

    tableWrapper.parentElement.insertBefore(overlay, tableWrapper.nextSibling);
    tableWrapper.style.display = "none";

    const pagination = document.getElementById("pagination");
    if (pagination) pagination.style.display = "none";
}

/* ─────────────────────────────────────────────
   RENDER TABLE
   ───────────────────────────────────────────── */
function renderProjects(list) {
    // Xóa overlay access denied nếu có
    const overlay = document.getElementById("accessDeniedOverlay");
    if (overlay) overlay.remove();

    const tableWrapper = projectListEl.closest("table") || projectListEl.parentElement;
    if (tableWrapper) tableWrapper.style.display = "";

    const pagination = document.getElementById("pagination");
    if (pagination) pagination.style.display = "";

    const fragment = document.createDocumentFragment();
    projectListEl.innerHTML = "";

    if (list.length === 0) {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td colspan="3" style="text-align:center;color:#868e96;padding:32px;">Không có dự án nào</td>`;
        projectListEl.appendChild(tr);
        setupPagination(list);
        return;
    }

    const start     = (currentPage - 1) * rowsPerPage;
    const paginated = list.slice(start, start + rowsPerPage);

    paginated.forEach(project => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${project.id}</td>
            <td>${escapeHtml(project.projectName)}</td>
            <td class="action">
                ${isAdmin ? `<button class="edit"   onclick="openEditModal(${project.id})">Sửa</button>` : ""}
                ${isAdmin ? `<button class="delete" onclick="openDeleteModal(${project.id})">Xóa</button>` : ""}
                <button class="detail" onclick="goToDetail(${project.id})">Chi tiết</button>
            </td>
        `;
        fragment.appendChild(tr);
    });

    projectListEl.appendChild(fragment);
    setupPagination(list);
}

/* ─────────────────────────────────────────────
   PAGINATION
   ───────────────────────────────────────────── */
function setupPagination(list) {
    const pageCount  = Math.ceil(list.length / rowsPerPage) || 1;
    const pagination = document.getElementById("pagination");
    pagination.innerHTML = "";

    // Prev
    const prevBtn    = document.createElement("button");
    prevBtn.innerText = "<";
    prevBtn.disabled  = currentPage <= 1;
    prevBtn.onclick   = () => { if (currentPage > 1) { currentPage--; renderProjects(filteredProjects()); } };
    pagination.appendChild(prevBtn);

    // Page numbers — hiển thị tối đa 5 trang quanh trang hiện tại
    const delta    = 2;
    const rangeStart = Math.max(1, currentPage - delta);
    const rangeEnd   = Math.min(pageCount, currentPage + delta);

    if (rangeStart > 1) {
        appendPageBtn(pagination, 1);
        if (rangeStart > 2) appendEllipsis(pagination);
    }
    for (let i = rangeStart; i <= rangeEnd; i++) appendPageBtn(pagination, i);
    if (rangeEnd < pageCount) {
        if (rangeEnd < pageCount - 1) appendEllipsis(pagination);
        appendPageBtn(pagination, pageCount);
    }

    // Next
    const nextBtn    = document.createElement("button");
    nextBtn.innerText = ">";
    nextBtn.disabled  = currentPage >= pageCount;
    nextBtn.onclick   = () => { if (currentPage < pageCount) { currentPage++; renderProjects(filteredProjects()); } };
    pagination.appendChild(nextBtn);
}

function appendPageBtn(container, i) {
    const btn       = document.createElement("button");
    btn.innerText   = i;
    if (i === currentPage) btn.classList.add("active");
    btn.onclick = () => { currentPage = i; renderProjects(filteredProjects()); };
    container.appendChild(btn);
}

function appendEllipsis(container) {
    const span       = document.createElement("span");
    span.innerText   = "…";
    span.style.cssText = "padding:0 6px;color:#868e96;align-self:center;";
    container.appendChild(span);
}

/* ─────────────────────────────────────────────
   SEARCH
   ───────────────────────────────────────────── */
function filteredProjects() {
    const keyword       = searchInput.value.toLowerCase().trim();
    const visibleProjects = getVisibleProjects();
    return keyword
        ? visibleProjects.filter(p => (p.projectName || "").toLowerCase().includes(keyword))
        : visibleProjects;
}

searchInput.addEventListener("input", () => {
    currentPage = 1;
    renderProjects(filteredProjects());
});

/* ─────────────────────────────────────────────
   MODAL: THÊM / SỬA (chỉ admin)
   ───────────────────────────────────────────── */
if (addBtn) {
    addBtn.onclick = function () {
        if (!isAdmin) { showToast("Bạn không có quyền thực hiện thao tác này", "error"); return; }
        selectedProjectId = null;
        document.getElementById("projectName").value = "";
        document.getElementById("projectDesc").value = "";
        clearProjectErrors();
        projectModal.style.display = "flex";
    };
}

function closeProjectModal() {
    projectModal.style.display = "none";
    clearProjectErrors();
}

function openEditModal(id) {
    if (!isAdmin) { showToast("Bạn không có quyền chỉnh sửa dự án", "error"); return; }
    selectedProjectId = id;
    const project = projects.find(p => p.id === id);
    if (!project) return;
    document.getElementById("projectName").value = project.projectName;
    document.getElementById("projectDesc").value = project.desc || "";
    clearProjectErrors();
    projectModal.style.display = "flex";
}

function clearProjectErrors() {
    const errEl = document.getElementById("errorName");
    if (errEl) errEl.textContent = "";
    const nameEl = document.getElementById("projectName");
    if (nameEl) nameEl.style.borderColor = "";
    const descEl = document.getElementById("projectDesc");
    if (descEl) descEl.style.borderColor = "";
}

function saveProject() {
    if (!isAdmin) { showToast("Bạn không có quyền thực hiện thao tác này", "error"); return; }

    const name = document.getElementById("projectName").value.trim();
    const desc = document.getElementById("projectDesc").value.trim();
    const nameEl = document.getElementById("projectName");
    const descEl = document.getElementById("projectDesc");
    const errEl  = document.getElementById("errorName");

    // Reset
    if (nameEl) nameEl.style.borderColor = "";
    if (descEl) descEl.style.borderColor = "";
    if (errEl)  errEl.textContent = "";

    if (!name) {
        if (errEl) errEl.textContent = "Tên dự án không được để trống";
        if (nameEl) { nameEl.style.borderColor = "#e03131"; nameEl.focus(); }
        return;
    }
    if (name.length < 3 || name.length > 100) {
        if (errEl) errEl.textContent = "Tên dự án phải từ 3 đến 100 ký tự";
        if (nameEl) { nameEl.style.borderColor = "#e03131"; nameEl.focus(); }
        return;
    }
    if (!desc) {
        showToast("Mô tả dự án không được để trống", "warning");
        if (descEl) { descEl.style.borderColor = "#e03131"; descEl.focus(); }
        return;
    }
    if (desc.length < 10 || desc.length > 500) {
        showToast("Mô tả dự án phải từ 10 đến 500 ký tự", "warning");
        if (descEl) { descEl.style.borderColor = "#e03131"; descEl.focus(); }
        return;
    }

    const isDuplicate = projects.some(p =>
        (p.projectName || "").trim().toLowerCase() === name.toLowerCase() && p.id !== selectedProjectId
    );
    if (isDuplicate) {
        if (errEl) errEl.textContent = "Tên dự án đã tồn tại";
        if (nameEl) { nameEl.style.borderColor = "#e03131"; nameEl.focus(); }
        return;
    }

    if (selectedProjectId === null) {
        const newId = projects.length ? projects[projects.length - 1].id + 1 : 1;
        projects.push({ id: newId, projectName: name, desc, members: [] });
        // Khởi tạo data rỗng cho project mới
        localStorage.setItem("project_" + newId, JSON.stringify({ members: [], tasks: [] }));
        showToast("Thêm dự án thành công!", "success");
    } else {
        const project = projects.find(p => p.id === selectedProjectId);
        if (project) { project.projectName = name; project.desc = desc; }
        showToast("Cập nhật dự án thành công!", "success");
        // ✅ my-task.js đọc trực tiếp từ "projects" + "project_N" — không cần sync riêng
    }

    localStorage.setItem(projectKey, JSON.stringify(projects));
    closeProjectModal();
    renderProjects(filteredProjects());
}

/* ─────────────────────────────────────────────
   MODAL: XOÁ (chỉ admin)
   ───────────────────────────────────────────── */
function openDeleteModal(id) {
    if (!isAdmin) { showToast("Bạn không có quyền xoá dự án", "error"); return; }
    selectedProjectId = id;
    deleteModal.style.display = "flex";
}

function closeDeleteModal() {
    deleteModal.style.display = "none";
}

function confirmDelete() {
    if (!isAdmin) { showToast("Bạn không có quyền xoá dự án", "error"); return; }

    // Lấy danh sách member của project trước khi xóa để sync
    const deletedProjectData = JSON.parse(localStorage.getItem("project_" + selectedProjectId));

    // Xóa data riêng của project
    localStorage.removeItem("project_" + selectedProjectId);

    projects = projects.filter(p => p.id !== selectedProjectId);
    localStorage.setItem(projectKey, JSON.stringify(projects));

    // ✅ Đồng bộ lại projects_<username> cho tất cả member của project vừa xóa
    if (deletedProjectData && Array.isArray(deletedProjectData.members)) {
        // Không còn cần sync projects_/tasks_ vì my-task.js đọc trực tiếp từ project_N
        // Chỉ cần đảm bảo project_N đã bị xóa (đã làm ở trên)
    }

    closeDeleteModal();
    const maxPage = Math.ceil(getVisibleProjects().length / rowsPerPage) || 1;
    if (currentPage > maxPage) currentPage = maxPage;
    renderProjects(filteredProjects());
    showToast("Đã xoá dự án thành công!", "success");
}

/* ─────────────────────────────────────────────
   NAVIGATE TO DETAIL
   ───────────────────────────────────────────── */
function goToDetail(projectId) {
    window._navigateTo
        ? window._navigateTo("project-details.html?id=" + projectId)
        : (window.location.href = "project-details.html?id=" + projectId);
}

/* ─────────────────────────────────────────────
   LOGOUT
   ───────────────────────────────────────────── */
const logoutBtnEl = document.getElementById("logoutBtn");
if (logoutBtnEl) {
    logoutBtnEl.addEventListener("click", function (e) {
        e.preventDefault();
        localStorage.removeItem("currentUser");
        window._navigateTo ? window._navigateTo("login.html") : (window.location.href = "login.html");
    });
}

/* ─────────────────────────────────────────────
   TOAST — dùng window.showToast từ auth.js
   Fallback nếu auth.js chưa load
   ───────────────────────────────────────────── */
function showToast(message, type = "error") {
    if (window.showToast && window.showToast !== showToast) {
        window.showToast(message, type);
        return;
    }
    // Inline fallback (không nên xảy ra nếu auth.js được load đúng)
    const existing = document.getElementById("toastNotification");
    if (existing) existing.remove();
    const colors = {
        error:   "#fa5252", success: "#40c057", warning: "#fab005", info: "#1971c2"
    };
    const t = document.createElement("div");
    t.id = "toastNotification";
    t.style.cssText = "position:fixed;top:22px;right:22px;z-index:99999;background:#fff;border:1px solid #dee2e6;border-left:4px solid " + (colors[type]||colors.error) + ";border-radius:10px;padding:14px 16px;min-width:300px;font-family:'Inter',sans-serif;font-size:14px;color:#212529;box-shadow:0 4px 16px rgba(0,0,0,.1);";
    t.textContent = message;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
}

/* ─────────────────────────────────────────────
   SEED DATA — chỉ chạy khi chưa có data
   ADMIN_EMAILS đồng bộ với login.js/register.js
   ───────────────────────────────────────────── */
(function seedInitialData() {
    if (localStorage.getItem("projects")) return;

    const ADMIN_EMAILS = ["tvmptit0511@gmail.com"];

    // Seed users mẫu — không ghi đè nếu đã có
    if (!localStorage.getItem("users")) {
        localStorage.setItem("users", JSON.stringify([
            { id: 1, username: "tvmptit0511", email: "tvmptit0511@gmail.com", fullName: "Nguyễn Văn Admin", role: "admin",  password: "Admin@123" },
            { id: 2, username: "binh02",       email: "binh@gmail.com",        fullName: "Trần Thị Bình",    role: "user",   password: "User@123"  },
            { id: 3, username: "cuong03",      email: "cuong@gmail.com",       fullName: "Lê Văn Cường",     role: "user",   password: "User@123"  },
            { id: 4, username: "dung04",       email: "dung@gmail.com",        fullName: "Phạm Thị Dung",    role: "user",   password: "User@123"  },
            { id: 5, username: "em05",         email: "em@gmail.com",          fullName: "Hoàng Minh Em",    role: "user",   password: "User@123"  }
        ]));
    }

    // Danh sách projects — schema: id, projectName, desc, members[{ userId, role }]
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
    // ✅ Đảm bảo key "projects" lưu đúng schema { userId, role } — xóa data cũ nếu members bị rỗng
    const existingRaw = localStorage.getItem("projects");
    if (existingRaw) {
        try {
            const existing = JSON.parse(existingRaw);
            if (Array.isArray(existing) && existing.some(p => !p.members || p.members.length === 0)) {
                // Merge: giữ nguyên id/projectName/desc, nhưng lấy members từ project_N
                const merged = existing.map(p => {
                    const pd = JSON.parse(localStorage.getItem("project_" + p.id));
                    if (!pd || !Array.isArray(pd.members) || pd.members.length === 0) return p;
                    const users = JSON.parse(localStorage.getItem("users")) || [];
                    return {
                        ...p,
                        members: pd.members.map(m => ({
                            userId: (users.find(u => u.email === m.email))?.id ?? m.id,
                            role:   m.role
                        }))
                    };
                });
                localStorage.setItem("projects", JSON.stringify(merged));
            }
        } catch(e) {}
    }
    localStorage.setItem("projects", JSON.stringify(seedProjects));
    // ✅ KHÔNG còn lưu projects_<username> hay tasks_<username>

    // Chi tiết từng project — schema mới: assigneeId=userId(số), label chuẩn
    const project1Data = {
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
    const project2Data = {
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
    const project3Data = {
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

    localStorage.setItem("project_1", JSON.stringify(project1Data));
    localStorage.setItem("project_2", JSON.stringify(project2Data));
    localStorage.setItem("project_3", JSON.stringify(project3Data));
    // ✅ KHÔNG lưu tasks_<username> / projects_<username> — my-task.js đọc trực tiếp từ project_N

    console.log("✅ [project-manager] Seed data khởi tạo thành công (schema mới)!");
})();

// Reload lại projects sau seed
projects = JSON.parse(localStorage.getItem(projectKey)) || [];

/* ─────────────────────────────────────────────
   INIT
   ───────────────────────────────────────────── */
initRoleUI();