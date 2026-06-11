import { db } from "./firebase-config.js"; 
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", async function () {

    // 1. دالة تحديث قيم الـ DOM وتفعيل العدادات
    function updateCounter(selector, newValue) {
        const el = document.querySelector(selector);
        if(el) {
            el.setAttribute('data-target', newValue); // تحديث القيمة
            el.innerText = '0'; // إعادة تصفير للأنيميشن
        }
    }

    // 2. دالة الأنيميشن للعدادات
    const startCounters = () => {
        const counters = document.querySelectorAll('.counter-value');
        const speed = 200; 

        counters.forEach(counter => {
            const animate = () => {
                const target = +counter.getAttribute('data-target');
                const count = +counter.innerText;
                const increment = target / speed;

                if (count < target) {
                    counter.innerText = Math.ceil(count + increment);
                    setTimeout(animate, 10);
                } else {
                    counter.innerText = target;
                }
            };
            animate();
        });
    };

    // 3. دالة جلب البيانات والحساب
    const calculateAndDisplayStats = async () => {
        try {
            const querySnapshot = await getDocs(collection(db, "orders"));
            let successfulOrders = 0;
            
            querySnapshot.forEach((doc) => {
                const order = doc.data();
                if (order.status === "approved" || order.status === "delivered") {
                    successfulOrders++;
                }
            });

            // المعادلات البسيطة
            const wasteReduction = Math.min(20 + (successfulOrders * 5), 95);
            const costSavings = Math.min(10 + (successfulOrders * 3), 60);
            const farmerProfit = Math.min(15 + (successfulOrders * 2), 50);

            // تحديث الـ DOM
            updateCounter('[data-type="waste"]', wasteReduction);
            updateCounter('[data-type="savings"]', costSavings);
            updateCounter('[data-type="profit"]', farmerProfit);

            // تشغيل الأنيميشن بعد التحديث
            startCounters();

        } catch (error) {
            console.error("خطأ في حساب النسب:", error);
        }
    };

    // استدعاء العملية
    await calculateAndDisplayStats();

    // تأثير الـ Navbar
    const navbar = document.querySelector('.navbar');
    window.addEventListener('scroll', () => {
        if (navbar) {
            if (window.scrollY > 50) {
                navbar.classList.add('bg-white', 'shadow');
                navbar.classList.remove('bg-light');
            } else {
                navbar.classList.add('bg-light');
                navbar.classList.remove('bg-white', 'shadow');
            }
        }
    });
});