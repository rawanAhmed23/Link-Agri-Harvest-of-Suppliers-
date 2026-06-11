// js/auth.js
import { auth, db } from './firebase-config.js';
import { 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    onAuthStateChanged,
    signOut 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

import { 
    doc, 
    setDoc, 
    getDoc 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// تحديد العناصر من الـ DOM
const authForm = document.getElementById('auth-form');
const authTitle = document.getElementById('auth-title');
const submitBtn = document.getElementById('submit-btn');
const toggleAuthLink = document.getElementById('toggle-auth');

const nameField = document.getElementById('name-field');
const roleField = document.getElementById('role-field');

const emailInput = document.getElementById('user-email');
const passwordInput = document.getElementById('user-password');
const nameInput = document.getElementById('user-name');

let isSignUpMode = false; // الوضع الافتراضي هو تسجيل الدخول

// 1️⃣ التبديل بين وضع الدخول والتسجيل (Toggle Mode)
toggleAuthLink.addEventListener('click', (e) => {
    e.preventDefault();
    isSignUpMode = !isSignUpMode;

    if (isSignUpMode) {
        authTitle.innerText = "إنشاء حساب جديد في المنصة";
        submitBtn.innerText = "تسجيل حساب جديد";
        toggleAuthLink.innerText = "لديك حساب بالفعل؟ سجل دخولك";
        nameField.classList.remove('d-none'); // إظهار خانة الاسم
        roleField.classList.remove('d-none'); // إظهار خانة نوع الحساب
        nameInput.required = true;
    } else {
        authTitle.innerText = "تسجيل الدخول إلى حسابك";
        submitBtn.innerText = "دخول";
        toggleAuthLink.innerText = "ليس لديك حساب؟ سجل الآن";
        nameField.classList.add('d-none'); // إخفاء خانة الاسم
        roleField.classList.add('d-none'); // إخفاء خانة نوع الحساب
        nameInput.required = false;
    }
});

// 2️⃣ التعامل مع إرسال الفورم (Form Submission)
authForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (isSignUpMode) {
        // === منطق إنشاء حساب جديد ===
        const name = nameInput.value.trim();
        const role = document.querySelector('input[name="user-role"]:checked').value; // farmer أو buyer

        try {
            submitBtn.disabled = true;
            submitBtn.innerText = "جاري إنشاء الحساب...";

            // أ) إنشاء المستخدم في Firebase Auth
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            // ب) حفظ بياناته ونوعه (Role) في Firestore Database
            await setDoc(doc(db, "users", user.uid), {
                fullName: name,
                email: email,
                role: role,
                createdAt: new Date().toISOString()
            });

            alert("تم إنشاء الحساب بنجاح!");
            redirectUserBasedOnRole(role);

        } catch (error) {
            console.error("Error during signup:", error);
            alert("حدث خطأ أثناء التسجيل: " + translateError(error.code));
            submitBtn.disabled = false;
            submitBtn.innerText = "تسجيل حساب جديد";
        }

    } else {
        // === منطق تسجيل الدخول ===
        try {
            submitBtn.disabled = true;
            submitBtn.innerText = "جاري الدخول...";

            // أ) تسجيل الدخول بالبريد وكلمة المرور
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            // ب) جلب نوع الحساب (Role) من Firestore للتوجه للوحة الصحيحة
            const userDoc = await getDoc(doc(db, "users", user.uid));
            
            if (userDoc.exists()) {
                const userData = userDoc.data();
                redirectUserBasedOnRole(userData.role);
            } else {
                alert("لم يتم العثور على بيانات هذا المستخدم!");
                submitBtn.disabled = false;
                submitBtn.innerText = "دخول";
            }

        } catch (error) {
            console.error("Error during login:", error);
            alert("خطأ في تسجيل الدخول: " + translateError(error.code));
            submitBtn.disabled = false;
            submitBtn.innerText = "دخول";
        }
    }
});

// دالة التوجيه بناءً على الدور
function redirectUserBasedOnRole(role) {
    if (role === 'farmer') {
        window.location.href = 'farmer-dashboard.html';
    } else if (role === 'buyer') {
        window.location.href = 'buyer-dashboard.html';
    }
}

// دالة مساعدة لترجمة أخطاء الـ Firebase الشائعة للعربية
function translateError(code) {
    switch(code) {
        case 'auth/email-already-in-use': return 'هذا البريد الإلكتروني مستخدم بالفعل.';
        case 'auth/weak-password': return 'كلمة المرور ضعيفة جداً (يجب ألا تقل عن 6 أحرف).';
        case 'auth/invalid-credential': return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
        default: return 'يرجى المحاولة مرة أخرى لاحقاً.';
    }
}