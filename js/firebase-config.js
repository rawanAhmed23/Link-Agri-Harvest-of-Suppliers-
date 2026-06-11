// js/firebase-config.js

// استيراد المكتبات من الـ CDN لتشتغل مباشرة في المتصفح
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { initializeFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-analytics.js";

// الـ Config الحقيقي الخاص بمشروعك Link-Agri
const firebaseConfig = {
  apiKey: "AIzaSyCC5oR-g9t5r6IXpcnm0SQ-t8Rle8-Weh4",
  authDomain: "link-agri-harvest-of-suppliers.firebaseapp.com",
  projectId: "link-agri-harvest-of-suppliers",
  storageBucket: "link-agri-harvest-of-suppliers.firebasestorage.app",
  messagingSenderId: "1070681225007",
  appId: "1:1070681225007:web:6be225ed63c8d0e9c713da",
  measurementId: "G-G8E56XGFH1"
};

// تهيئة Firebase
const app = initializeApp(firebaseConfig);

// تصدير الخدمات للاستخدام في ملفات الـ Auth والـ Dashboards
export const auth = getAuth(app);
export const db = getFirestore(app);
export const analytics = getAnalytics(app);