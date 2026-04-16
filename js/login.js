// =============================================
//  LOGIN.JS
// =============================================

const emailInput    = document.getElementById("email");
const passwordInput = document.getElementById("password");
const form          = document.getElementById("loginForm");
const emailSuccess  = document.getElementById("emailSuccess");
const togglePassword= document.getElementById("togglePassword");
const loginModal    = document.getElementById("loginModal");
const goDashboard   = document.getElementById("goDashboard");

/* ================= ADMIN EMAIL WHITELIST ================= */
// Phải đồng bộ với register.js
const ADMIN_EMAILS = ["tvmptit0511@gmail.com"];

/* ================= VALIDATE ================= */
function validateEmail() {
    const value      = emailInput.value.trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const errorText  = emailInput.parentElement.querySelector(".error");

    if (!value) {
        errorText.innerText         = "Vui lòng nhập email";
        emailSuccess.style.display  = "none";
        return false;
    }
    if (!emailRegex.test(value)) {
        errorText.innerText         = "Email không đúng định dạng";
        emailSuccess.style.display  = "none";
        return false;
    }

    errorText.innerText        = "";
    emailSuccess.style.display = "inline";
    return true;
}

function validatePassword() {
    const value     = passwordInput.value;
    const errorText = passwordInput.closest(".form-group").querySelector(".error");

    if (!value) {
        errorText.innerText = "Vui lòng nhập mật khẩu";
        return false;
    }
    errorText.innerText = "";
    return true;
}

/* ================= REALTIME ================= */
emailInput.addEventListener("input", validateEmail);
passwordInput.addEventListener("input", validatePassword);

/* ================= TOGGLE PASSWORD ================= */
togglePassword.addEventListener("click", () => {
    if (passwordInput.type === "password") {
        passwordInput.type = "text";
        togglePassword.classList.replace("fa-eye", "fa-eye-slash");
    } else {
        passwordInput.type = "password";
        togglePassword.classList.replace("fa-eye-slash", "fa-eye");
    }
});

/* ================= SUBMIT ================= */
form.addEventListener("submit", function (e) {
    e.preventDefault();

    const emailValid = validateEmail();
    const passValid  = validatePassword();
    if (!emailValid || !passValid) return;

    const users = JSON.parse(localStorage.getItem("users")) || [];
    const user  = users.find(u => u.email === emailInput.value.trim());

    if (!user) {
        emailInput.parentElement.querySelector(".error").innerText = "Email chưa đăng ký";
        emailSuccess.style.display = "none";
        return;
    }

    if (user.password !== passwordInput.value) {
        passwordInput.closest(".form-group").querySelector(".error").innerText = "Mật khẩu không đúng";
        return;
    }

    // Đồng bộ lại role theo whitelist (xử lý tài khoản cũ)
    user.role = ADMIN_EMAILS.includes(user.email) ? "admin" : (user.role || "user");

    // Cập nhật lại role trong danh sách users
    const updatedUsers = users.map(u => u.email === user.email ? { ...u, role: user.role } : u);
    localStorage.setItem("users", JSON.stringify(updatedUsers));
    localStorage.setItem("currentUser", JSON.stringify(user));

    loginModal.style.display = "flex";
});

goDashboard.addEventListener("click", function () {
    const redirect = sessionStorage.getItem("redirectAfterLogin");
    sessionStorage.removeItem("redirectAfterLogin");
    window.location.href = redirect || "project-manager.html";
});