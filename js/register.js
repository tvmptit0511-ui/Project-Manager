// =============================================
//  REGISTER.JS
// =============================================

const nameInput    = document.getElementById("name");
const emailInput   = document.getElementById("email");
const passwordInput= document.getElementById("password");
const confirmInput = document.getElementById("confirmPassword");
const form         = document.getElementById("registerForm");

const modal    = document.getElementById("successModal");
const loginBtn = document.getElementById("loginBtn");

/* ================= ADMIN EMAIL WHITELIST ================= */
const ADMIN_EMAILS = ["tvmptit0511@gmail.com"];

/* ================= HELPERS ================= */
function setError(input, message) {
    input.nextElementSibling.innerText = message;
    input.classList.add("error-border");
}

function setSuccess(input) {
    input.nextElementSibling.innerText = "";
    input.classList.remove("error-border");
}

/* ================= VALIDATE FUNCTIONS ================= */
function validateName() {
    const value     = nameInput.value.trim();
    const nameRegex = /^[A-Za-zÀ-ỹ\s]+$/;

    if (!value)                  { setError(nameInput, "Vui lòng nhập họ và tên"); return false; }
    if (value.length < 5)        { setError(nameInput, "Tên phải có ít nhất 5 ký tự"); return false; }
    if (!nameRegex.test(value))  { setError(nameInput, "Tên chỉ được chứa chữ cái"); return false; }

    setSuccess(nameInput);
    return true;
}

function validateEmail() {
    const value      = emailInput.value.trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

    if (!value)                  { setError(emailInput, "Vui lòng nhập email"); return false; }
    if (!emailRegex.test(value)) { setError(emailInput, "Email phải đúng định dạng (abc@example.com)"); return false; }

    setSuccess(emailInput);
    return true;
}

function validatePassword() {
    const value         = passwordInput.value;
    const passwordRegex = /^(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/;

    if (!value)                     { setError(passwordInput, "Vui lòng nhập mật khẩu"); return false; }
    if (!passwordRegex.test(value)) { setError(passwordInput, "≥8 ký tự, có chữ hoa, số, ký tự đặc biệt"); return false; }

    setSuccess(passwordInput);
    return true;
}

function validateConfirm() {
    const value = confirmInput.value;

    if (!value)                        { setError(confirmInput, "Vui lòng nhập lại mật khẩu"); return false; }
    if (value !== passwordInput.value) { setError(confirmInput, "Mật khẩu nhập lại không đúng"); return false; }

    setSuccess(confirmInput);
    return true;
}

/* ================= REALTIME EVENTS ================= */
nameInput.addEventListener("input", validateName);
emailInput.addEventListener("input", validateEmail);
passwordInput.addEventListener("input", () => { validatePassword(); validateConfirm(); });
confirmInput.addEventListener("input", validateConfirm);

/* ================= SUBMIT ================= */
form.addEventListener("submit", function (e) {
    e.preventDefault();

    const isValid = validateName() && validateEmail() && validatePassword() && validateConfirm();
    if (!isValid) return;

    const email = emailInput.value.trim();
    let users   = JSON.parse(localStorage.getItem("users")) || [];

    if (users.some(u => u.email === email)) {
        setError(emailInput, "Email đã tồn tại");
        return;
    }

    const newId    = users.length > 0 ? users[users.length - 1].id + 1 : 1;
    const username = email.split("@")[0];
    const role     = ADMIN_EMAILS.includes(email) ? "admin" : "user";

    users.push({
        id:       newId,
        fullName: nameInput.value.trim(),
        email:    email,
        username: username,
        password: passwordInput.value,
        role:     role
    });
    localStorage.setItem("users", JSON.stringify(users));

    modal.style.display = "flex";
    form.reset();
});

loginBtn.addEventListener("click", function () {
    window.location.href = "login.html";
});