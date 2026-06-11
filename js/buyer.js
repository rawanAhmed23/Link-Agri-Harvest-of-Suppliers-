// js/buyer.js
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { collection, onSnapshot, query, orderBy, addDoc, doc, getDoc, where } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// المتغيرات العالمية لإدارة حالة الصفحة
let currentUserName = "مشتري معتمد";
let allCrops = [];          // تخزين كافة المحاصيل القادمة من السيرفر للتحكم بالـ Pagination
let currentPage = 1;        // الصفحة الحالية
const itemsPerPage = 6;     // عدد الكروت في كل صفحة (عرض 6 منتجات مثل لقطة الشاشة)
let expenseChart = null;    // كائن الشارت لتحديثه باستمرار

// 1️⃣ حماية الصفحة والتأكد من تسجيل الدخول وسحب اسم المشتري وتفعيل مراقبة البيانات ديناميكياً
onAuthStateChanged(auth, async (user) => {
    if (user) {
        console.log("المشتري الحالي مسجل بـ ID:", user.uid);

        try {
            const nameElement = document.getElementById('user-name-display');
            const userDocRef = doc(db, "users", user.uid);
            const userDocSnap = await getDoc(userDocRef);

            if (userDocSnap.exists()) {
                const userData = userDocSnap.data();

                if (userData.role !== 'buyer') {
                    alert("عذراً، هذا الحساب مسجل كمزارع ولا يملك صلاحية دخول لوحة تحكم المشتري.");
                    window.location.href = 'farmer-dashboard.html';
                    return;
                }

                currentUserName = userData.fullName || "مشتري معتمد";
                if (nameElement) nameElement.innerText = currentUserName;
            } else {
                currentUserName = user.displayName || "مشتري معتمد";
                if (nameElement) nameElement.innerText = currentUserName;
            }

            // بعد التأكد من هوية المشتري، نقوم بتشغيل المراقبة اللحظية للإحصائيات والطلبات الخاصة به
            initBuyerStatsAndCharts(user.uid);

        } catch (error) {
            console.error("خطأ أثناء جلب بيانات المستخدم:", error);
            if (document.getElementById('user-name-display')) {
                document.getElementById('user-name-display').innerText = "مشتري معتمد";
            }
        }
    } else {
        window.location.href = 'auth.html';
    }
});

document.addEventListener("DOMContentLoaded", function () {
    // تجهيز مخطط الدونات شارت الفارغ مبدئياً
    initEmptyExpenseChart();

    // 2️⃣ السحب اللحظي (Live) للمحاصيل من Firestore لإدارة الـ Pagination والكروت
    const marketplaceContainer = document.getElementById('marketplace-products');

    if (marketplaceContainer) {
        const cropsQuery = query(
            collection(db, "crops"),
            where("status", "!=", "waste"), // هذا الشرط يمنع ظهور التالف
            orderBy("createdAt", "desc")
        );

        onSnapshot(cropsQuery, (snapshot) => {
            allCrops = []; // إعادة تصفير المصفوفة المحلية عند أي تحديث بالـ DB

            snapshot.forEach((doc) => {
                allCrops.push({
                    id: doc.id,
                    ...doc.data()
                });
            });

            // رندر الصفحة الحالية بناءً على البيانات المتوفرة
            renderMarketplacePage();
        });
    }

    // ربط مستمعي الأحداث لأزرار الـ Pagination
    document.getElementById('btn-prev-page').addEventListener('click', (e) => {
        e.preventDefault();
        if (currentPage > 1) {
            currentPage--;
            renderMarketplacePage();
        }
    });

    document.getElementById('btn-next-page').addEventListener('click', (e) => {
        e.preventDefault();
        const totalPages = Math.ceil(allCrops.length / itemsPerPage);
        if (currentPage < totalPages) {
            currentPage++;
            renderMarketplacePage();
        }
    });

    // 3️⃣ تفعيل زر تسجيل الخروج
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            signOut(auth).then(() => {
                window.location.href = 'auth.html';
            }).catch((error) => {
                console.error("خطأ أثناء تسجيل الخروج", error);
            });
        });
    }
});

// دالة رندرة الكروت والتحكم بالصفحات (Pagination)
function renderMarketplacePage() {
    const marketplaceContainer = document.getElementById('marketplace-products');
    const paginationInfo = document.getElementById('pagination-info');

    if (!marketplaceContainer) return;
    marketplaceContainer.innerHTML = '';

    if (allCrops.length === 0) {
        marketplaceContainer.innerHTML = `
            <div class="col-12 text-center py-4">
                <p class="text-muted fs-5">لا توجد محاصيل معروضة في السوق حالياً. انتظر حتى يضيف المزارعون منتجاتهم.</p>
            </div>`;
        paginationInfo.innerText = "عرض 0 إلى 0 من إجمالي 0 منتج";
        return;
    }

    // حساب المؤشرات الخاصة بالتقطيع والـ Slice
    const totalItems = allCrops.length;
    const totalPages = Math.ceil(totalItems / itemsPerPage);

    // الأمان لضمان عدم خروج الصفحة الحالية عن النطاق
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = Math.min(startIndex + itemsPerPage, totalItems);

    const paginatedItems = allCrops.slice(startIndex, endIndex);

    // بناء الكروت للصفحة الحالية
    paginatedItems.forEach((crop) => {
        const statusBadge = crop.status === 'ready'
            ? '<span class="badge bg-success mb-2">جاهز فوراً</span>'
            : '<span class="badge bg-warning text-dark mb-2">طلب مسبق (قيد النمو)</span>';

        const cardHtml = `
            <div class="col-md-4 mb-4">
                <div class="card h-100 shadow-sm border-0 position-relative">
                    <div class="card-body d-flex flex-column">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <h5 class="card-title text-success fw-bold mb-0">${crop.cropName}</h5>
                            ${statusBadge}
                        </div>
                        <div class="mb-3 text-muted">
                            <div class="mb-1"><strong>📦 الكمية المتوفرة:</strong> ${crop.quantity} كيلو</div>
                            <div class="mb-1"><strong>💰 السعر:</strong> <span class="price-value">${crop.price}</span> ج.م / كيلو</div>
                            <div class="mb-1"><strong>📅 تاريخ الحصاد:</strong> ${crop.harvestDate || 'غير محدد'}</div>
                        </div>
                        
                        <div class="input-group input-group-sm mb-3 mt-auto">
                            <span class="input-group-text">الكمية المطلوبة</span>
                            <input type="number" class="form-control order-qty" value="10" min="1" max="${crop.quantity}">
                            <span class="input-group-text">كيلو</span>
                        </div>

                        <button class="btn btn-success w-100 order-btn" 
                                data-id="${crop.id}" 
                                data-farmer="${crop.farmerId || ''}">
                            طلب شراء مباشر
                        </button>
                    </div>
                </div>
            </div>`;
        marketplaceContainer.innerHTML += cardHtml;
    });

    // تحديث التكست الخاص بمعلومات الـ Pagination أسفل الـ Cards
    paginationInfo.innerText = `عرض من ${startIndex + 1} إلى ${endIndex} من إجمالي ${totalItems} منتج (صفحة ${currentPage} من ${totalPages})`;

    // إعداد حالات تفعيل وتعطيل أزرار الأكشن السابقة والتالية
    document.getElementById('btn-prev-page').classList.toggle('disabled', currentPage === 1);
    document.getElementById('btn-next-page').classList.toggle('disabled', currentPage === totalPages);

    // إعادة ربط أزرار الشراء للكروت الجديدة المعروضة
    setupOrderButtons();
}

// دالة إرسال الطلب لـ Firestore
function setupOrderButtons() {
    document.querySelectorAll('.order-btn').forEach(button => {
        button.addEventListener('click', async function () {
            const cardBody = this.closest('.card-body');
            const cropId = this.getAttribute('data-id');
            const farmerId = this.getAttribute('data-farmer');
            const cropName = cardBody.querySelector('.card-title').innerText;
            const cropData = allCrops.find(crop => crop.id === cropId);

            const priceText = cardBody.querySelector('.price-value').innerText;
            const pricePerKg = parseFloat(priceText) || 0;
            const quantityInput = cardBody.querySelector('.order-qty');
            const requestedQuantity = parseFloat(quantityInput.value);

            if (requestedQuantity <= 0 || isNaN(requestedQuantity)) {
                alert("برجاء تحديد كمية صالحة للشراء.");
                return;
            }

            try {
                this.disabled = true;
                this.innerHTML = `<span class="spinner-border spinner-border-sm" role="status"></span> جاري الإرسال...`;

                const orderData = {

                    buyerId: auth.currentUser ? auth.currentUser.uid : "anonymous",

                    buyerName: currentUserName,

                    farmerId: farmerId,

                    cropId: cropId,

                    cropName: cropName,

                    // 👇 البيانات الجديدة المهمة
                    cropCategory: cropData?.category || "others",

                    cropStatus: cropData?.status || "ready",

                    harvestDate: cropData?.harvestDate || null,

                    quantity: requestedQuantity,

                    totalPrice: requestedQuantity * pricePerKg,

                    status: "pending",

                    createdAt: new Date().toISOString()
                };

                await addDoc(collection(db, "orders"), orderData);
                alert(`🎉 تم إرسال طلب شراء لـ ${requestedQuantity} كيلو من (${cropName}) بنجاح! سيظهر الآن في لوحة المزارع.`);

            } catch (error) {
                console.error("Error creating order:", error);
                alert("فشل إرسال الطلب، تحقق من اتصالك بالإنترنت.");
            } finally {
                this.disabled = false;
                this.innerHTML = `طلب شراء مباشر`;
            }
        });
    });
}

// تهيئة الدونات شارت لأول مرة بشكل صامت
function initEmptyExpenseChart() {
    const expenseCtx = document.getElementById('buyerExpenseChart');
    if (expenseCtx) {
        expenseChart = new Chart(expenseCtx.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: ['خضروات', 'فاكهة', 'حبوب', 'أخرى'],
                datasets: [{
                    data: [0, 0, 0, 0],
                    backgroundColor: [
                        '#1976d2',
                        '#ffb74d',
                        '#26a69a',
                        '#ab47bc'
                    ]
                }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }
}

// 4️⃣ دالة المراقبة الشاملة والربط الديناميكي للمؤشرات والرسوم البيانية (Gantt & Doughnut)
// 4️⃣ دالة المراقبة الشاملة والربط الديناميكي للمؤشرات والرسوم البيانية (Gantt & Doughnut)
function initBuyerStatsAndCharts(buyerId) {
    // تأكد من أن الـ query لا تحتوي على حقول متباينة (Inequality filters) 
    // إذا كنت لا تزال ترى خطأ 400، يجب إنشاء الفهرس من الرابط في الـ Console
    const ordersQuery = query(collection(db, "orders"), where("buyerId", "==", buyerId));

    onSnapshot(ordersQuery, (snapshot) => {
        let totalSpent = 0;
        let upcomingCount = 0;

        let veggiesSum = 0;
        let fruitsSum = 0;
        let grainsSum = 0;
        let othersSum = 0;

        const ganttTasks = [];

        snapshot.forEach((doc) => {
            const order = doc.data();
            const price = order.totalPrice || 0;
            const name = order.cropName || "غير محدد";

            // أ) حساب المشتريات المقبولة (Approved)
            if (order.status === "approved") {
                const orderDate = order.createdAt ? new Date(order.createdAt) : new Date();
                const now = new Date();

                if (orderDate.getMonth() === now.getMonth() && orderDate.getFullYear() === now.getFullYear()) {
                    totalSpent += price;
                }

                switch (order.cropCategory) {
                    case "vegetables": veggiesSum += price; break;
                    case "fruits": fruitsSum += price; break;
                    case "grains": grainsSum += price; break;
                    default: othersSum += price;
                }
            }

            // ب) حساب الشحنات القادمة (Approved or Pending)
            if (order.status === "approved" || order.status === "pending") {
                upcomingCount++;

                // جـ) تنقية البيانات للـ Gantt Chart لمنع أخطاء NaN
                // نحول التاريخ لصيغة YYYY-MM-DD
                const rawStart = order.createdAt ? new Date(order.createdAt) : new Date();
                const rawEnd = order.harvestDate ? new Date(order.harvestDate) : new Date(Date.now() + 7 * 86400000);
                
                // التأكد من أن التواريخ صالحة (ليست NaN)
                if (!isNaN(rawStart.getTime()) && !isNaN(rawEnd.getTime())) {
                    ganttTasks.push({
                        id: doc.id,
                        name: `شحنة ${name} (${order.quantity || 0} ك)`,
                        start: rawStart.toISOString().split('T')[0],
                        end: rawEnd.toISOString().split('T')[0],
                        progress: order.status === "approved" ? 60 : 20
                    });
                }
            }
        });

        // تحديث الـ Widgets
        const spentEl = document.getElementById('total-spent-display');
        const upcomingEl = document.getElementById('upcoming-shipments-display');
        if(spentEl) spentEl.innerText = `${totalSpent.toLocaleString('ar-EG')} ج.م`;
        if(upcomingEl) upcomingEl.innerText = `${upcomingCount} شحنات قيد المتابعة`;

        // د) تحديث الـ Doughnut Chart
        if (typeof expenseChart !== 'undefined' && expenseChart) {
            expenseChart.data.datasets[0].data = [veggiesSum, fruitsSum, grainsSum, othersSum];
            expenseChart.update();
        }

        // هـ) رندرة الـ Gantt Chart (مع التحقق من وجود البيانات)
        const ganttContainer = document.getElementById('buyer-gantt-chart');
        if (ganttContainer) {
            ganttContainer.innerHTML = ''; // تنظيف الحاوية
            
            if (ganttTasks.length > 0) {
                try {
                    new Gantt("#buyer-gantt-chart", ganttTasks, {
                        view_mode: 'Day',
                        language: 'en',
                        custom_popup_html: (task) => `<div class="p-2 fw-bold text-dark">${task.name}</div>`
                    });
                } catch (err) {
                    console.error("خطأ في مكتبة Gantt:", err);
                }
            } else {
                ganttContainer.innerHTML = `<p class="text-muted text-center py-4">لا توجد شحنات لعرضها.</p>`;
            }
        }
    });
}