/* ==========================================================================
   PERFUMES LUIS: INTEGRACIÓN DIRECTA CON FIREBASE (MÓDULOS ESM NATIVOS)
   Proyecto: perfumesluis-b2876
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
    getAuth, 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword, 
    signOut, 
    updateProfile, 
    updatePassword, 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
    getFirestore, 
    collection, 
    doc, 
    setDoc, 
    getDoc, 
    getDocs, 
    addDoc, 
    updateDoc, 
    deleteDoc, 
    query, 
    where, 
    orderBy, 
    limit 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// Configuración de Firebase: NUEVO proyecto perfumesluis-b2876
const firebaseConfig = {
  apiKey: "AIzaSyDTiop4G6zw4IOPId38lj2s6mmLNDMpVtk",
  authDomain: "perfumesluis-b2876.firebaseapp.com",
  projectId: "perfumesluis-b2876",
  storageBucket: "perfumesluis-b2876.firebasestorage.app",
  messagingSenderId: "853799892691",
  appId: "1:853799892691:web:4bb1249d8c81a72ed78626",
  measurementId: "G-QSPPEM217L"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Instancias de Auth y Firestore
const auth = getAuth(app);
const db = getFirestore(app);

/* --------------------------------------------------------------------------
   Analytics con carga segura y diferida:
   - Se importa solo cuando la página terminó de cargar (no bloquea el inicio).
   - isSupported() evita errores en file://, navegadores sin soporte o bloqueadores.
   - Cualquier fallo se captura: la tienda sigue funcionando sin Analytics.
   -------------------------------------------------------------------------- */
function startAnalyticsSafely() {
    const run = async () => {
        try {
            const mod = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-analytics.js");
            if (await mod.isSupported()) {
                mod.getAnalytics(app);
            }
        } catch (error) {
            console.warn("Analytics no disponible en este entorno:", error.message);
        }
    };
    const schedule = () => ("requestIdleCallback" in window ? requestIdleCallback(run) : setTimeout(run, 1500));
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
}
startAnalyticsSafely();

// ID del administrador maestro.
// IMPORTANTE: cambia este correo por el del dueño de Perfumes Luis. Quien se registre
// con este correo recibe el rol "admin" en Firestore (colección "users").
const ADMIN_EMAIL = "mandreisport@gmail.com";
// Correos que la interfaz reconoce como administrador (se conserva el que ya usaba app.js).
const ADMIN_EMAILS = [ADMIN_EMAIL, "mandreistore@gmail.com"];

/* ==========================================================================
   MÓDULO: AUTENTICACIÓN
   ========================================================================== */

export async function signUpUser(email, password, name) {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        
        await updateProfile(user, {
            displayName: name,
            photoURL: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?q=80&w=250&auto=format&fit=crop"
        });

        // Crear documento del usuario en Firestore
        await setDoc(doc(db, "users", user.uid), {
            uid: user.uid,
            name: name,
            email: email,
            role: email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? "admin" : "client",
            photoURL: user.photoURL,
            createdAt: new Date().toISOString()
        });

        return user;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function loginUser(email, password) {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        return userCredential.user;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function logoutUser() {
    try {
        await signOut(auth);
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function updateUserData(name, photoURL) {
    try {
        const user = auth.currentUser;
        if (!user) throw new Error("No hay usuario autenticado.");

        await updateProfile(user, { displayName: name, photoURL: photoURL });
        
        await updateDoc(doc(db, "users", user.uid), {
            name: name,
            photoURL: photoURL
        });

        return user;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function changeUserPassword(newPass) {
    try {
        const user = auth.currentUser;
        if (!user) throw new Error("No hay usuario autenticado.");
        await updatePassword(user, newPass);
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getUserProfile(uid) {
    const docRef = doc(db, "users", uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return docSnap.data();
    } else {
        return null;
    }
}

/* ==========================================================================
   MÓDULO: GESTIÓN DE PRODUCTOS (CRUD FIRESTORE)
   ========================================================================= */

export async function createProduct(productData) {
    try {
        const docRef = await addDoc(collection(db, "products"), {
            ...productData,
            createdAt: new Date().toISOString(),
            salesCount: 0
        });
        return docRef.id;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getAllProducts() {
    try {
        const querySnapshot = await getDocs(collection(db, "products"));
        const products = [];
        querySnapshot.forEach((doc) => {
            products.push({ id: doc.id, ...doc.data() });
        });
        return products;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function updateProductData(productId, updatedData) {
    try {
        const docRef = doc(db, "products", productId);
        await updateDoc(docRef, updatedData);
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function deleteProductFromDb(productId) {
    try {
        await deleteDoc(doc(db, "products", productId));
    } catch (error) {
        throw new Error(error.message);
    }
}

/* ==========================================================================
   MÓDULO: CATEGORÍAS (NUEVO) — colección "categories"
   ========================================================================== */

// Acepta un objeto { name, imgUrl, createdAt } (también sigue aceptando solo el nombre como texto).
// imgUrl guarda la portada: una URL https o una imagen optimizada en Base64 (igual que los productos).
export async function createCategoryInDb(data) {
    try {
        const payload = typeof data === "string" ? { name: data } : (data || {});
        const docRef = await addDoc(collection(db, "categories"), {
            name: payload.name,
            imgUrl: payload.imgUrl || "",
            createdAt: payload.createdAt || new Date().toISOString()
        });
        return docRef.id;
    } catch (error) {
        throw new Error(error.message);
    }
}

// Edita una categoría existente (nombre y/o imagen de portada).
export async function updateCategoryInDb(categoryId, data) {
    try {
        const changes = {};
        if (data && data.name !== undefined) changes.name = data.name;
        if (data && data.imgUrl !== undefined) changes.imgUrl = data.imgUrl || "";
        await updateDoc(doc(db, "categories", categoryId), changes);
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getAllCategoriesFromDb() {
    try {
        const snap = await getDocs(collection(db, "categories"));
        const list = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        return list;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function deleteCategoryFromDb(categoryId) {
    try {
        await deleteDoc(doc(db, "categories", categoryId));
    } catch (error) {
        throw new Error(error.message);
    }
}

/* ==========================================================================
   MÓDULO: POSTS DE VIDEO (NUEVO) — colección "posts"
   ========================================================================== */

export async function createPostInDb(postData) {
    try {
        const docRef = await addDoc(collection(db, "posts"), {
            ...postData,
            createdAt: postData.createdAt || new Date().toISOString()
        });
        return docRef.id;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getAllPostsFromDb() {
    try {
        const snap = await getDocs(collection(db, "posts"));
        const list = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function deletePostFromDb(postId) {
    try {
        await deleteDoc(doc(db, "posts", postId));
    } catch (error) {
        throw new Error(error.message);
    }
}

/* ==========================================================================
   MÓDULO: FAVORITOS
   ========================================================================== */

export async function toggleFavoriteInDb(userId, productId) {
    try {
        const favRef = doc(db, "favorites", `${userId}_${productId}`);
        const docSnap = await getDoc(favRef);

        if (docSnap.exists()) {
            await deleteDoc(favRef);
            return false; // Eliminado
        } else {
            await setDoc(favRef, {
                userId,
                productId,
                createdAt: new Date().toISOString()
            });
            return true; // Agregado
        }
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getUserFavorites(userId) {
    try {
        const q = query(collection(db, "favorites"), where("userId", "==", userId));
        const querySnapshot = await getDocs(q);
        const favoriteIds = [];
        querySnapshot.forEach((doc) => {
            favoriteIds.push(doc.data().productId);
        });
        return favoriteIds;
    } catch (error) {
        throw new Error(error.message);
    }
}

/* ==========================================================================
   MÓDULO: PEDIDOS HISTÓRICOS
   ========================================================================== */

export async function createOrderInDb(userId, items, total, extra = {}) {
    try {
        // extra: { customer, shipping, subtotal, shippingCost }
        const docRef = await addDoc(collection(db, "orders"), {
            userId: userId || "guest",
            items: items.map(i => ({ id: i.id, name: i.name, ml: i.ml || null, quantity: i.quantity, price: i.price })),
            total: total,
            ...extra,
            status: "pendiente",
            createdAt: new Date().toISOString()
        });
        // Una presentación distinta (ml) del mismo perfume comparte stock: se suma por producto
        const byProduct = {};
        items.forEach(i => { byProduct[i.id] = (byProduct[i.id] || 0) + i.quantity; });
        await Promise.all(Object.entries(byProduct).map(async ([id, qty]) => {
            try {
                const productRef = doc(db, "products", id);
                const prodSnap = await getDoc(productRef);
                if (prodSnap.exists()) {
                    const d = prodSnap.data();
                    await updateDoc(productRef, {
                        salesCount: (d.salesCount || 0) + qty,
                        stock: Math.max(0, (d.stock || 0) - qty)
                    });
                }
            } catch (stockError) {
                console.warn("No se pudo actualizar stock de", id, stockError.message);
            }
        }));
        return docRef.id;
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getUserOrdersFromDb(userId) {
    try {
        const q = query(collection(db, "orders"), where("userId", "==", userId));
        const querySnapshot = await getDocs(q);
        const orders = [];
        querySnapshot.forEach((doc) => {
            orders.push({ id: doc.id, ...doc.data() });
        });
        return orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getAllOrdersAdmin() {
    try {
        const querySnapshot = await getDocs(collection(db, "orders"));
        const orders = [];
        querySnapshot.forEach((doc) => {
            orders.push({ id: doc.id, ...doc.data() });
        });
        return orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function updateOrderStatus(orderId, newStatus) {
    try {
        const orderRef = doc(db, "orders", orderId);
        await updateDoc(orderRef, { status: newStatus });
    } catch (error) {
        throw new Error(error.message);
    }
}

export async function getSystemStats() {
    try {
        const [usersSnap, productsSnap, ordersSnap] = await Promise.all([
            getDocs(collection(db, "users")),
            getDocs(collection(db, "products")),
            getDocs(collection(db, "orders"))
        ]);

        return {
            usersCount: usersSnap.size,
            productsCount: productsSnap.size,
            ordersCount: ordersSnap.size
        };
    } catch (error) {
        throw new Error(error.message);
    }
}

// Exportación global de herramientas Firebase
export { auth, db, onAuthStateChanged, ADMIN_EMAIL, ADMIN_EMAILS };
