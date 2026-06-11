// js/farmer.js
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
    collection,
    addDoc,
    query,
    where,
    onSnapshot,
    doc,
    updateDoc,
    orderBy,
    getDoc,
    getDocs,       // <--- أضف هذه
    deleteDoc,
    increment
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

let currentFarmerId = null;

// 🌟 متغيرات التحكم في الفلترة والصفحات لجدول الطلبات الواردة
let allOrders = [];         // سنخزن هنا كل الطلبات القادمة من الفايربيز
let currentPage = 1;        // الصفحة الحالية لجدول الطلبات
const rowsPerPage = 4;      // عدد عناصر الطلبات في كل صفحة
let currentFilter = 'all';  // الفلتر الافتراضي للطلبات (all, pending, approved, rejected)
let selectedCropForEdit = null;

// 🌟 متغيرات التحكم في الفلترة والصفحات لجدول المنتجات المعروضة
let allCrops = [];          // سنخزن هنا كل محاصيل المزارع القادمة من الفايربيز
let cropCurrentPage = 1;    // الصفحة الحالية لجدول المنتجات
const cropRowsPerPage = 4;  // عدد عناصر المنتجات في كل صفحة
let cropCurrentFilter = 'all'; // الفلتر الافتراضي للمحاصيل (all, ready, pre-harvest, waste)

// 🌟 متغيرات عالمية مؤقتة للمنتج النشط حالياً داخل الـ Modal
let selectedCropForAction = null;
let bootstrapModalInstance = null;

// متغيرات عالمية للاحتفاظ بنسخ الـ Charts لتفادي مشكلة التداخل عند التحديث اللحظي
let salesChartInstance = null;
let cropsPieChartInstance = null;

// 1️⃣ التحقق من حالة تسجيل الدخول وحماية الصفحة وعرض الاسم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentFarmerId = user.uid;
        console.log("المزارع الحالي مسجل بـ ID:", currentFarmerId);

        try {
            const nameElement = document.getElementById('user-name-display');
            const userDocRef = doc(db, "users", user.uid);
            const userDocSnap = await getDoc(userDocRef);

            if (userDocSnap.exists()) {
                const userData = userDocSnap.data();

                if (userData.role !== 'farmer') {
                    alert("عذراً، هذا الحساب مسجل كمشتري ولا يملك صلاحية دخول لوحة تحكم المزارع.");
                    window.location.href = 'buyer-dashboard.html';
                    return;
                }

                if (nameElement) {
                    nameElement.innerText = userData.fullName || "مزارع معتمد";
                }
            } else {
                if (nameElement) nameElement.innerText = user.displayName || "مزارع معتمد";
            }
        } catch (error) {
            console.error("خطأ أثناء جلب بيانات المستخدم:", error);
            if (document.getElementById('user-name-display')) {
                document.getElementById('user-name-display').innerText = "مزارع معتمد";
            }
        }

        // تشغيل مستمعات البيانات اللحظية
        listenToFarmerCrops(user.uid);
        listenToIncomingOrders(user.uid);
        listenToDashboardMetricsNested(user.uid); // تشغيل المستمع الموحد المضمون
    } else {
        window.location.href = 'auth.html';
    }
});

document.addEventListener("DOMContentLoaded", function () {
    // 🌟 ربط أحداث عناصر الـ Filtering والـ Pagination لجدول الطلبات الواردة وجدول المنتجات المعروضة
    setupFilterAndPaginationEvents();

    // 🌟 ربط أحداث الـ Modal الإجرائية الخاصة بالهدر والتالف والحذف النهائي
    setupModalActionListeners();

    // 2️⃣ منطق فورم إضافة محصول جديد وحفظه في Firestore
    const addCropForm = document.getElementById('add-crop-form');
    if (addCropForm) {
        addCropForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            if (!currentFarmerId) {
                alert("جلسة العمل انتهت، يرجى إعادة تسجيل الدخول.");
                return;
            }

            const cropName = addCropForm.querySelector('input[type="text"]').value.trim();
            const quantity = parseFloat(addCropForm.querySelectorAll('input[type="number"]')[0].value);
            const price = parseFloat(addCropForm.querySelectorAll('input[type="number"]')[1].value);
            const status = addCropForm.querySelectorAll('select')[0].value;

            const category = document.getElementById('crop-category').value;
            const harvestDate = addCropForm.querySelector('input[type="date"]').value;
            const submitBtn = addCropForm.querySelector('button[type="submit"]');

            try {
                submitBtn.disabled = true;
                submitBtn.innerText = "جاري رفع المنتج للسوق...";

                const cropData = {
                    farmerId: currentFarmerId,
                    cropName: cropName,
                    quantity: quantity,
                    price: price,
                    status: status,
                    category: category,
                    harvestDate: harvestDate ? harvestDate : "متاح فوراً",
                    createdAt: new Date().toISOString()
                };

                await addDoc(collection(db, "crops"), cropData);
                alert("🎉 تم نشر محصولك بنجاح في السوق المفتوح!");
                addCropForm.reset();

            } catch (error) {
                console.error("حدث خطأ أثناء إضافة المحصول:", error);
                alert("عذرًا، فشل رفع البيانات. يرجى المحاولة مرة أخرى.");
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerText = "عرض في السوق";
            }
        });
    }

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

// 4️⃣ جلب وإدارة محاصيل المزارع الحالي في الجدول (مدمج بها الفلترة والـ Pagination)
function listenToFarmerCrops(farmerId) {
    const cropsContainer = document.getElementById('farmer-crops-list');
    if (!cropsContainer) return;

    const cropsQuery = query(collection(db, "crops"), where("farmerId", "==", farmerId));

    onSnapshot(cropsQuery, (snapshot) => {
        // تخزين كافة المحاصيل التابعة للمزارع الحالي وفرزها بالوقت من الأحدث للأقدم
        allCrops = snapshot.docs.map(docSnapshot => ({
            id: docSnapshot.id,
            ...docSnapshot.data()
        })).sort((a, b) => {
            const dateA = new Date(a.createdAt || 0);
            const dateB = new Date(b.createdAt || 0);
            return dateB - dateA;
        });

        // استدعاء دالة العرض المنقحة والمقسمة لجدول المنتجات
        displayCropsTableIndexed();
    });
}

// 🌟 دالة معالجة فلترة وعرض جدول المنتجات بالـ Pagination بشكل سليم
function displayCropsTableIndexed() {
    const cropsContainer = document.getElementById('farmer-crops-list');
    if (!cropsContainer) return;

    // أ) مرحلة التصفية والفلترة لجدول المنتجات (تدعم النصوص العربية والإنجليزية بدقة)
    let filteredCrops = allCrops;
    if (cropCurrentFilter !== 'all') {
        filteredCrops = allCrops.filter(crop => {
            const status = crop.status ? crop.status.trim().toLowerCase() : '';
            if (cropCurrentFilter === 'ready') {
                return status === 'ready' || status === 'جاهز فوراً';
            }
            if (cropCurrentFilter === 'pre-harvest') {
                return status === 'pre-harvest' || status === 'حجز مسبق' || status === 'pre-order';
            }
            if (cropCurrentFilter === 'waste') {
                return status === 'waste' || status === 'تالف' || status === 'تالف/هدر';
            }
            return false;
        });
    }

    // ب) حسابات التقسيم والصفحات لجدول المنتجات
    const totalItems = filteredCrops.length;
    const totalPages = Math.ceil(totalItems / cropRowsPerPage) || 1;

    if (cropCurrentPage > totalPages) cropCurrentPage = totalPages;

    const startIndex = (cropCurrentPage - 1) * cropRowsPerPage;
    const endIndex = startIndex + cropRowsPerPage;
    const paginatedCrops = filteredCrops.slice(startIndex, endIndex);

    // ج) رسم وتحديث جدول المنتجات بالـ HTML
    cropsContainer.innerHTML = '';

    if (paginatedCrops.length === 0) {
        cropsContainer.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">لا توجد منتجات معروضة مطابقة للفلتر المحدد.</td></tr>`;
        updateCropPaginationUIElements(totalPages, totalItems, startIndex, 0);
        return;
    }

    paginatedCrops.forEach((crop) => {
        const cropId = crop.id;
        const cleanStatus = crop.status ? crop.status.trim().toLowerCase() : '';

        let statusBadge = '';
        if (cleanStatus === 'ready' || cleanStatus === 'جاهز فوراً') {
            statusBadge = '<span class="badge bg-success">جاهز فوراً</span>';
        } else if (cleanStatus === 'waste' || cleanStatus === 'تالف') {
            statusBadge = '<span class="badge bg-danger">🔴 تالف / هدر</span>';
        } else {
            statusBadge = '<span class="badge bg-warning text-dark">حجز مسبق</span>';
        }

        const rowHtml = `
            <tr>
                <td><strong>${crop.cropName}</strong></td>
                <td>${crop.quantity} كيلو</td>
                <td>${crop.price} ج.م</td>
                <td>${statusBadge}</td>
                <td>
                <button class="btn btn-sm btn-outline-primary open-edit-modal-btn me-1" data-id="${cropId}">
                <i class="fa-solid fa-pen-to-square"></i>
            </button>
                    <button class="btn btn-sm btn-outline-danger open-crop-modal-btn" data-id="${cropId}">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
        cropsContainer.innerHTML += rowHtml;
    });

    setupCropActionButtons();
    updateCropPaginationUIElements(totalPages, totalItems, startIndex, paginatedCrops.length);
    setupEditButtonListeners(); // تأكد من إعداد مستمعات زر التعديل بعد تحديث الجدول
}

// دالة إعداد زر التعديل (أضيفيها مع الدوال الأخرى)
function setupEditButtonListeners() {
    document.querySelectorAll('.open-edit-modal-btn').forEach(button => {
        button.addEventListener('click', function () {
            const id = this.getAttribute('data-id');
            selectedCropForEdit = allCrops.find(c => c.id === id);

            if (selectedCropForEdit) {
                document.getElementById('edit-modal-crop-name').innerText = selectedCropForEdit.cropName;
                document.getElementById('new-crop-qty').value = selectedCropForEdit.quantity;
                new bootstrap.Modal(document.getElementById('editCropModal')).show();
            }
        });
    });
}

// دالة حفظ التعديل في فايربيز
document.getElementById('confirm-edit-btn').addEventListener('click', async () => {
    if (!selectedCropForEdit) return;

    const newQty = parseFloat(document.getElementById('new-crop-qty').value);
    if (isNaN(newQty) || newQty < 0) {
        alert("يرجى إدخال كمية صحيحة.");
        return;
    }

    try {
        const cropRef = doc(db, "crops", selectedCropForEdit.id);
        await updateDoc(cropRef, { quantity: newQty });
        
        alert("تم تحديث الكمية بنجاح!");
        bootstrap.Modal.getInstance(document.getElementById('editCropModal')).hide();
        // سيقوم onSnapshot بتحديث الجدول تلقائياً
    } catch (err) {
        console.error("خطأ في التحديث:", err);
        alert("حدث خطأ أثناء التحديث.");
    }
});

// 🌟 دالة تحديث واجهة أزرار ونصوص الصفحات (UI Counter) لجدول المنتجات
function updateCropPaginationUIElements(totalPages, totalItems, startIndex, currentPageItemsCount) {
    const infoText = document.getElementById('cropPaginationInfo');
    const prevBtn = document.getElementById('cropPrevBtn');
    const nextBtn = document.getElementById('cropNextBtn');

    if (infoText) {
        if (totalItems === 0) {
            infoText.innerText = "عرض 0 من إجمالي 0 منتج";
        } else {
            infoText.innerText = `عرض من ${startIndex + 1} إلى ${startIndex + currentPageItemsCount} من إجمالي ${totalItems} منتج (صفحة ${cropCurrentPage} من ${totalPages})`;
        }
    }

    if (prevBtn) prevBtn.disabled = (cropCurrentPage === 1);
    if (nextBtn) nextBtn.disabled = (cropCurrentPage === totalPages || totalItems === 0);
}

// 🌟 دالة إعداد مستمعات أحداث الحذف لجدول المنتجات المعروضة لفتح الـ Modal التفاعلي الجديد
function setupCropActionButtons() {
    document.querySelectorAll('.open-crop-modal-btn').forEach(button => {
        button.replaceWith(button.cloneNode(true));
    });

    document.querySelectorAll('.open-crop-modal-btn').forEach(button => {
        button.addEventListener('click', function () {
            const id = this.getAttribute('data-id');
            const targetCrop = allCrops.find(c => c.id === id);

            if (targetCrop) {
                selectedCropForAction = targetCrop;

                // ملء واجهة الـ Modal بالبيانات اللحظية للمنتج المختار
                document.getElementById('modal-crop-name').innerText = targetCrop.cropName;
                document.getElementById('modal-crop-qty').innerText = targetCrop.quantity;
                document.getElementById('waste-qty-input').value = '';
                document.getElementById('waste-error-msg').classList.add('d-none');

                // إظهار النافذة المنبثقة برمجياً عبر Bootstrap API
                if (!bootstrapModalInstance) {
                    bootstrapModalInstance = new bootstrap.Modal(document.getElementById('cropActionModal'));
                }
                bootstrapModalInstance.show();
            }
        });
    });
}

// 🌟 دالة التحكم ومعالجة القرارات التنفيذية داخل الـ Modal (الحذف الكلي أو الهدر الجزئي)
function setupModalActionListeners() {
    const absoluteDeleteBtn = document.getElementById('confirm-absolute-delete-btn');
    const confirmWasteBtn = document.getElementById('confirm-waste-btn');
    const wasteInput = document.getElementById('waste-qty-input');
    const errorMsg = document.getElementById('waste-error-msg');

    if (absoluteDeleteBtn) {
        absoluteDeleteBtn.addEventListener('click', async () => {
            if (!selectedCropForAction) return;
            if (confirm(`هل أنت متأكد تماماً من حذف محصول "${selectedCropForAction.cropName}" نهائياً وبشكل قطعي من السوق؟`)) {
                try {
                    await deleteDoc(doc(db, "crops", selectedCropForAction.id));
                    bootstrapModalInstance.hide();
                    alert("تم حذف المحصول نهائياً بنجاح.");
                } catch (err) {
                    console.error("Error breaking crop document:", err);
                }
            }
        });
    }

    if (confirmWasteBtn) {
        confirmWasteBtn.addEventListener('click', async () => {
            if (!selectedCropForAction) return;

            const enteredWasteQty = parseFloat(wasteInput.value);
            if (isNaN(enteredWasteQty) || enteredWasteQty <= 0) {
                alert("يرجى إدخال كمية تالفة صحيحة أكبر من الصفر.");
                return;
            }

            if (enteredWasteQty > selectedCropForAction.quantity) {
                errorMsg.classList.remove('d-none');
                return;
            }

            try {
                errorMsg.classList.add('d-none');
                confirmWasteBtn.disabled = true;
                confirmWasteBtn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> جاري التسجيل...`;

                const cropRef = doc(db, "crops", selectedCropForAction.id);

                if (enteredWasteQty === selectedCropForAction.quantity) {
                    // إذا كانت الكمية التالفة تساوي كامل المخزون: حول الحالة لـ waste
                    await updateDoc(cropRef, { status: 'waste' });
                } else {
                    // إذا كانت كمية جزئية: خصم الكمية من المنتج الأصلي
                    const updatedStockQty = selectedCropForAction.quantity - enteredWasteQty;
                    await updateDoc(cropRef, { quantity: updatedStockQty });

                    // البحث عن سجل "تالف" سابق لنفس المنتج لزيادته
                    const wasteQuery = query(
                        collection(db, "crops"),
                        where("farmerId", "==", selectedCropForAction.farmerId),
                        where("cropName", "==", selectedCropForAction.cropName),
                        where("status", "==", "waste")
                    );

                    const wasteSnapshot = await getDocs(wasteQuery); // الآن ستعمل هذه الدالة بعد الاستيراد

                    if (!wasteSnapshot.empty) {
                        // إذا وجدنا سجلاً سابقاً للتالف، نزيد الكمية فيه
                        const existingWasteDoc = wasteSnapshot.docs[0];
                        await updateDoc(existingWasteDoc.ref, {
                            quantity: increment(enteredWasteQty)
                        });
                    } else {
                        // إذا لم نجد سجلاً سابقاً للتالف، ننشئ واحداً جديداً
                        const wasteDataArchive = {
                            farmerId: selectedCropForAction.farmerId,
                            cropName: selectedCropForAction.cropName,
                            quantity: enteredWasteQty,
                            price: selectedCropForAction.price,
                            status: 'waste',
                            harvestDate: selectedCropForAction.harvestDate,
                            createdAt: new Date().toISOString()
                        };
                        await addDoc(collection(db, "crops"), wasteDataArchive);
                    }
                }

                bootstrapModalInstance.hide();
                alert(`📦 تم تسجيل ${enteredWasteQty} كيلو كـ تالف/هدر بنجاح!`);
            } catch (err) {
                console.error("حدث خطأ أثناء معالجة عملية الهدر والتالف:", err);
                alert("فشلت العملية، يرجى المحاولة لاحقاً.");
            } finally {
                confirmWasteBtn.disabled = false;
                confirmWasteBtn.innerHTML = `<i class="fa-solid fa-dumpster text-white me-1"></i> تسجيل كـ هدر وتالف`;
            }
        });
    }

    if (wasteInput) {
        wasteInput.addEventListener('input', () => {
            if (!selectedCropForAction) return;
            const entered = parseFloat(wasteInput.value);
            if (entered > selectedCropForAction.quantity) {
                errorMsg.classList.remove('d-none');
            } else {
                errorMsg.classList.add('d-none');
            }
        });
    }
}

// 5️⃣ جلب وإدارة طلبات الشراء الواردة في الجدول (مدمج بها الـ Filtering والـ Pagination لقطع الـ Scroll)
function listenToIncomingOrders(farmerId) {
    const ordersContainer = document.getElementById('farmer-orders-list');
    if (!ordersContainer) return;

    const ordersQuery = query(collection(db, "orders"), where("farmerId", "==", farmerId));

    onSnapshot(ordersQuery, (snapshot) => {
        // تخزين كافة طلبات المزارع الحالي في المصفوفة العالمية بعد فرزها بالوقت
        allOrders = snapshot.docs.map(docSnapshot => ({
            id: docSnapshot.id,
            ...docSnapshot.data()
        })).sort((a, b) => {
            const dateA = new Date(a.createdAt || 0);
            const dateB = new Date(b.createdAt || 0);
            return dateB - dateA;
        });

        // استدعاء دالة بناء وعرض الجدول المقسم والمنقح
        displayOrdersTableIndexed();
    });
}

// 🌟 دالة معالجة الفلترة وعرض الأسطر بالـ Pagination بشكل سليم للطلبات الواردة
function displayOrdersTableIndexed() {
    const ordersContainer = document.getElementById('farmer-orders-list');
    if (!ordersContainer) return;

    // أ) مرحلة التصفية والفلترة (Filtering) للطلبات
    let filteredOrders = allOrders;
    if (currentFilter !== 'all') {
        filteredOrders = allOrders.filter(order => {
            const status = order.status ? order.status.trim().toLowerCase() : 'pending';
            if (currentFilter === 'pending') return status === 'pending' || status === 'قيد الانتظار';
            if (currentFilter === 'approved') return status === 'approved' || status === 'accepted' || status === 'تمت الموافقة';
            if (currentFilter === 'rejected') return status === 'rejected' || status === 'مرفوض';
            return false;
        });
    }

    // ب) حسابات التقسيم والصفحات (Pagination Calculations) للطلبات
    const totalItems = filteredOrders.length;
    const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;

    if (currentPage > totalPages) currentPage = totalPages;

    const startIndex = (currentPage - 1) * rowsPerPage;
    const endIndex = startIndex + rowsPerPage;
    const paginatedOrders = filteredOrders.slice(startIndex, endIndex);

    // ج) رسم وتحديث الجدول بالـ HTML للطلبات
    ordersContainer.innerHTML = '';

    if (paginatedOrders.length === 0) {
        ordersContainer.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">لا توجد طلبات شراء مطابقة للفلتر المحدد.</td></tr>`;
        updatePaginationUIElements(totalPages, totalItems, startIndex, 0);
        return;
    }

    paginatedOrders.forEach((order) => {
        const orderId = order.id;
        let statusBadge = '';
        let actionButtons = '';
        const status = order.status ? order.status.trim() : 'pending';

        if (status === 'pending' || status === 'قيد الانتظار') {
            statusBadge = '<span class="badge bg-warning text-dark">قيد الانتظار</span>';
            actionButtons = `
                <button class="btn btn-success btn-sm accept-btn me-1" data-id="${orderId}" data-crop="${order.cropId}" data-qty="${order.quantity}">✅ موافقة</button>
                <button class="btn btn-danger btn-sm reject-btn" data-id="${orderId}">❌ رفض</button>
            `;
        } else if (status === 'approved' || status === 'accepted' || status === 'تمت الموافقة') {
            statusBadge = '<span class="badge bg-success">تمت الموافقة ✅</span>';
            actionButtons = '<span class="text-muted small">تم خصم الكمية</span>';
        } else {
            statusBadge = '<span class="badge bg-danger">مرفوض ❌</span>';
            actionButtons = '<span class="text-muted small">تم الرفض</span>';
        }

        const rowHtml = `
            <tr>
                <td><strong>${order.cropName}</strong></td>
                <td>${order.buyerName || "مشتري معتمد"}</td>
                <td>${order.quantity} كيلو</td>
                <td><span class="text-success fw-bold">${order.totalPrice} ج.م</span></td>
                <td>${statusBadge}</td>
                <td>${actionButtons}</td>
            </tr>
        `;
        ordersContainer.innerHTML += rowHtml;
    });

    setupOrderActionButtons();
    updatePaginationUIElements(totalPages, totalItems, startIndex, paginatedOrders.length);
}

// 🌟 دالة تحديث واجهة أزرار ونصوص الصفحات (UI Counter) أسفل جدول الطلبات
function updatePaginationUIElements(totalPages, totalItems, startIndex, currentPageItemsCount) {
    const infoText = document.getElementById('pagination-info');
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');

    if (infoText) {
        if (totalItems === 0) {
            infoText.innerText = "عرض 0 من إجمالي 0 طلب";
        } else {
            infoText.innerText = `عرض من ${startIndex + 1} إلى ${startIndex + currentPageItemsCount} من إجمالي ${totalItems} طلب (صفحة ${currentPage} من ${totalPages})`;
        }
    }

    if (prevBtn) prevBtn.disabled = (currentPage === 1);
    if (nextBtn) nextBtn.disabled = (currentPage === totalPages || totalItems === 0);
}

// 🌟 دالة ربط أحداث القوائم المنسدلة وأزرار الـ Pagination للجدولين معاً
function setupFilterAndPaginationEvents() {
    // === جدول الطلبات الواردة ===
    const filterSelect = document.getElementById('order-status-filter');
    if (filterSelect) {
        filterSelect.addEventListener('change', (e) => {
            currentFilter = e.target.value;
            currentPage = 1;
            displayOrdersTableIndexed();
        });
    }

    const prevBtn = document.getElementById('prev-page-btn');
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            if (currentPage > 1) {
                currentPage--;
                displayOrdersTableIndexed();
            }
        });
    }

    const nextBtn = document.getElementById('next-page-btn');
    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            currentPage++;
            displayOrdersTableIndexed();
        });
    }

    // === جدول منتجاتك المعروضة حالياً في السوق (معالجة ذكية للفلتر) ===
    const cropFilterSelect = document.getElementById('cropFilterSelect');
    if (cropFilterSelect) {
        cropFilterSelect.addEventListener('change', (e) => {
            const selectedValue = e.target.value.trim();

            if (selectedValue.includes('all') || selectedValue.includes('الكل')) {
                cropCurrentFilter = 'all';
            } else if (selectedValue.includes('ready') || selectedValue.includes('جاهز')) {
                cropCurrentFilter = 'ready';
            } else if (selectedValue.includes('pre-harvest') || selectedValue.includes('pre-order') || selectedValue.includes('حجز')) {
                cropCurrentFilter = 'pre-harvest';
            } else if (selectedValue.includes('waste') || selectedValue.includes('تالف')) {
                cropCurrentFilter = 'waste';
            } else {
                cropCurrentFilter = selectedValue;
            }

            cropCurrentPage = 1; // تصفير الصفحة للبداية فوراً عند تغيير الفلتر
            displayCropsTableIndexed(); // إعادة بناء وعرض الجدول بالبيانات الجديدة
        });
    }

    const cropPrevBtn = document.getElementById('cropPrevBtn');
    if (cropPrevBtn) {
        cropPrevBtn.addEventListener('click', () => {
            if (cropCurrentPage > 1) {
                cropCurrentPage--;
                displayCropsTableIndexed();
            }
        });
    }

    const cropNextBtn = document.getElementById('cropNextBtn');
    if (cropNextBtn) {
        cropNextBtn.addEventListener('click', () => {
            cropCurrentPage++;
            displayCropsTableIndexed();
        });
    }
}

// 6️⃣ منطق أزرار القبول والرفض وتحديث المخزون للطلبات الواردة
function setupOrderActionButtons() {
    document.querySelectorAll('.accept-btn').forEach(button => {
        button.replaceWith(button.cloneNode(true));
    });
    document.querySelectorAll('.reject-btn').forEach(button => {
        button.replaceWith(button.cloneNode(true));
    });

    document.querySelectorAll('.accept-btn').forEach(button => {
        button.addEventListener('click', async function () {
            const orderId = this.getAttribute('data-id');
            const cropId = this.getAttribute('data-crop');
            const requestedQty = parseFloat(this.getAttribute('data-qty'));

            try {
                this.disabled = true;
                this.innerHTML = `<span class="spinner-border spinner-border-sm"></span>`;

                await updateDoc(doc(db, "orders", orderId), { status: "approved" });

                if (cropId) {
                    const cropRef = doc(db, "crops", cropId);
                    const cropSnap = await getDoc(cropRef);

                    if (cropSnap.exists()) {
                        const currentQty = cropSnap.data().quantity || 0;
                        const newQty = Math.max(0, currentQty - requestedQty);
                        await updateDoc(cropRef, { quantity: newQty });
                    }
                }
                alert("تم قبول الطلب وتحديث مخزون السوق بنجاح! 🎉");
            } catch (error) {
                console.error("خطأ أثناء قبول الطلب:", error);
                alert("حدث خطأ أثناء معالجة الطلب.");
            }
        });
    });

    document.querySelectorAll('.reject-btn').forEach(button => {
        button.addEventListener('click', async function () {
            const orderId = this.getAttribute('data-id');
            try {
                this.disabled = true;
                this.innerHTML = `<span class="spinner-border spinner-border-sm"></span>`;

                await updateDoc(doc(db, "orders", orderId), { status: "rejected" });
                alert("تم رفض الطلب. ❌");
            } catch (error) {
                console.error("خطأ أثناء رفض الطلب:", error);
                alert("حدث خطأ أثناء الرفض.");
            }
        });
    });
}

// 7️⃣ الدالة الذكية الموحدة (Nested OnSnapshot) لضمان التزامن وحساب الكروت بدقة
function listenToDashboardMetricsNested(farmerId) {
    if (!farmerId) return;

    const cropsQuery = query(collection(db, "crops"));
    let unsubscribeOrders = null;

    // الخطوة أ: مراقبة المحاصيل أولاً لبناء خريطة الحالات بشكل مضمون ومتزامن
    onSnapshot(cropsQuery, (cropsSnapshot) => {
        const localCropsMap = {};
        let readyCount = 0;
        let preOrderCount = 0;
        let wasteCount = 0;
        const ganttTasks = [];

        cropsSnapshot.forEach((doc) => {
            const crop = doc.data();
            const cropStatus = crop.status ? String(crop.status).trim().toLowerCase() : '';

            // حفظ حالة كل محصول باستخدام الـ ID كـ مفتاح (Key)
            localCropsMap[doc.id] = cropStatus;

            // حساب الإحصائيات الخاصة بالمزارع الحالي فقط
            if (crop.farmerId && String(crop.farmerId).trim() === String(farmerId).trim()) {
                if (cropStatus === "ready" || cropStatus === "جاهز فوراً") {
                    readyCount++;
                } else if (cropStatus === "pre-order" || cropStatus === "pre-harvest" || cropStatus === "حجز مسبق") {
                    preOrderCount++;
                } else if (cropStatus === "waste" || cropStatus === "تالف") {
                    wasteCount++;
                }

                const harvestDateStr = crop.harvestDate ? crop.harvestDate.trim() : '';
                if (harvestDateStr && !harvestDateStr.includes("فور") && !harvestDateStr.includes("ready") && cropStatus !== 'waste') {
                    ganttTasks.push({
                        id: doc.id,
                        name: crop.cropName,
                        start: new Date().toISOString().split('T')[0],
                        end: harvestDateStr,
                        progress: 45
                    });
                }
            }
        });

        // تحديث الرسم الدائري للمحاصيل والـ Gantt Chart
        updateCropsPieChart(readyCount, preOrderCount, wasteCount);
        updateGanttChart(ganttTasks);

        // الخطوة ب: بمجرد تجهيز وتحديث خريطة المحاصيل، نطلق مستمع الطلبات
        if (unsubscribeOrders) unsubscribeOrders();

        const ordersQuery = query(collection(db, "orders"));
        unsubscribeOrders = onSnapshot(ordersQuery, (ordersSnapshot) => {
            let totalSales = 0;
            let activePreOrdersCount = 0;
            let readyOrdersCount = 0; // حساب طلبات المنتجات الجاهزة

            // مصفوفة لتخزين مبيعات آخر 7 أيام (اليوم، أمس، قبل أمس، وهكذا)
            const dailySalesData = new Array(7).fill(0);

            // جلب أسماء الأيام لترتيب أعمدة الرسم البياني تبدأ من اليوم وتعود للخلف 7 أيام
            const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
            const chartLabels = [];
            const today = new Date();

            for (let i = 6; i >= 0; i--) {
                const d = new Date();
                d.setDate(today.getDate() - i);
                chartLabels.push(dayNames[d.getDay()]); // بناء أسماء الأعمدة ديناميكياً
            }

            ordersSnapshot.forEach((doc) => {
                const order = doc.data();

                if (order.farmerId && String(order.farmerId).trim() === String(farmerId).trim()) {
                    const status = order.status ? String(order.status).toLowerCase().trim() : 'pending';

                    // جلب الحالة الدقيقة للمحصول من الخريطة المحلية الجاهزة
                    const associatedCropStatus = localCropsMap[order.cropId] || '';

                    const isPreOrderCrop = associatedCropStatus === 'pre-order' ||
                        associatedCropStatus === 'pre-harvest' ||
                        associatedCropStatus === 'حجز مسبق';

                    const isReadyCrop = associatedCropStatus === 'ready' ||
                        associatedCropStatus === 'جاهز فوراً';

                    // 1) حساب طلبات الحجز المسبق النشطة (ليست مرفوضة)
                    if (isPreOrderCrop && status !== 'rejected' && status !== 'مرفوض') {
                        activePreOrdersCount++;
                    }

                    // 2) حساب طلبات المنتجات الجاهزة النشطة (ليست مرفوضة)
                    if (isReadyCrop && status !== 'rejected' && status !== 'مرفوض') {
                        readyOrdersCount++;
                    }

                    // حساب إجمالي المبيعات المؤكدة
                    if (status === "approved" || status === "accepted" || status === "completed" || status === "تمت الموافقة") {
                        const price = parseFloat(order.totalPrice) || 0;
                        totalSales += price;

                        // الفرز اليومي الذكي: فحص إذا كان الطلب تم خلال الـ 7 أيام الأخيرة
                        if (order.createdAt) {
                            const orderDate = new Date(order.createdAt);
                            const timeDiff = today.getTime() - orderDate.getTime();
                            const daysDiff = Math.floor(timeDiff / (1000 * 60 * 60 * 24)); // فرق الأيام

                            if (daysDiff >= 0 && daysDiff < 7) {
                                // وضعه في العمود المناسب بناءً على بعده عن تاريخ اليوم
                                dailySalesData[6 - daysDiff] += price;
                            }
                        }
                    }
                }
            });

            // تحديث كروت الأرقام لايف
            if (document.getElementById('total-sales-value')) {
                document.getElementById('total-sales-value').innerText = `${totalSales.toLocaleString()} ج.م`;
            }
            if (document.getElementById('active-preorders-count')) {
                document.getElementById('active-preorders-count').innerText = `${activePreOrdersCount} طلبات`;
            }
            // تحديث كارت طلبات المنتجات الجاهزة الجديد بدلاً من كارت نسبة الهدر القديم
            if (document.getElementById('ready-orders-count')) {
                document.getElementById('ready-orders-count').innerText = `${readyOrdersCount} طلبات`;
            }

            // استدعاء دالة الرسم البياني اليومي وتمرير البيانات والأسماء الديناميكية لها
            updateSalesBarChart(dailySalesData, chartLabels);
        });

    }, (error) => {
        console.error("خطأ في مستمع المقاييس الموحد:", error);
    });
}

// 📈 دالة تحديث رسم المبيعات البياني بشكل يومي آمن ومستمر
function updateSalesBarChart(dailyData, chartLabels) {
    const canvas = document.getElementById('farmerSalesChart');
    if (!canvas) return;

    if (salesChartInstance) salesChartInstance.destroy();

    salesChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: chartLabels, // أسماء الأيام السبعة الأخيرة ديناميكياً
            datasets: [{
                label: 'المبيعات اليومية بالجنيه (ج.م)',
                data: dailyData, // مبيعات كل يوم بالترتيب
                backgroundColor: '#2e7d32',
                borderRadius: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function (value) { return value + ' ج.م'; } // إضافة العملة على المحور الرأسي
                    }
                }
            }
        }
    });
}

// 🍕 دالة تحديث الرسم الدائري لحالة المحاصيل
function updateCropsPieChart(ready, preOrder, waste) {
    const canvas = document.getElementById('farmerCropsPieChart');
    if (!canvas) return;

    if (cropsPieChartInstance) cropsPieChartInstance.destroy();

    const finalData = (ready === 0 && preOrder === 0 && waste === 0) ? [1, 0, 0] : [ready, preOrder, waste];

    cropsPieChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'pie',
        data: {
            labels: ['جاهز فوراً', 'قيد النمو (حجز مسبق)', 'تالف/هدر'],
            datasets: [{
                data: finalData,
                backgroundColor: ['#2e7d32', '#ff9100', '#d32f2f']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}

async function addOrUpdateWasteProduct(db, productName, newQuantity) {
    // 1. البحث عن المنتج بنفس الاسم وحالة "تالف/هدر"
    const q = query(
        collection(db, "products"),
        where("productName", "==", productName),
        where("status", "==", "تالف/هدر")
    );

    const querySnapshot = await getDocs(q);

    if (!querySnapshot.empty) {
        // 2. إذا وجدنا المنتج، نقوم بتحديث الكمية الموجودة
        const doc = querySnapshot.docs[0];
        const docRef = doc.ref;

        // استخدام increment لتزويد الرقم الموجود مسبقاً
        await updateDoc(docRef, {
            quantity: increment(newQuantity)
        });
        console.log("تم تحديث الكمية للمنتج الموجود.");
    } else {
        // 3. إذا لم نجده، نضيفه كمنتج جديد
        await addDoc(collection(db, "products"), {
            productName: productName,
            quantity: newQuantity,
            status: "تالف/هدر",
            date: new Date()
        });
        console.log("تم إضافة منتج تالف جديد.");
    }
}

// 📅 دالة تحديث الـ Gantt Chart الحقيقي لايف من الفايربيز
function updateGanttChart(tasks) {
    const container = document.getElementById('farmer-gantt-chart');
    if (!container) return;

    container.innerHTML = "";

    if (tasks.length === 0) {
        container.innerHTML = `<p class="text-muted text-center py-4">لا توجد محاصيل قيد النمو (حجز مسبق) حالياً لجدولتها زمنياً.</p>`;
        return;
    }

    new Gantt("#farmer-gantt-chart", tasks, {
        view_mode: 'Day',
        language: 'en'
    });
}