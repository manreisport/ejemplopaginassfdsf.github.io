
/* ==========================================================================
   PERFUMES LUIS: CONTROLADOR GENERAL DE INTERFAZ & ESTADO DE APLICACIÓN
   ========================================================================== */

import { 
    auth, 
    signUpUser, 
    loginUser, 
    logoutUser, 
    updateUserData, 
    changeUserPassword, 
    getUserProfile, 
    createProduct, 
    getAllProducts, 
    updateProductData, 
    deleteProductFromDb, 
    toggleFavoriteInDb, 
    getUserFavorites, 
    createOrderInDb, 
    getUserOrdersFromDb, 
    getAllOrdersAdmin, 
    updateOrderStatus, 
    getSystemStats,
    createCategoryInDb,
    getAllCategoriesFromDb,
    deleteCategoryFromDb,
    updateCategoryInDb,
    createPostInDb,
    getAllPostsFromDb,
    deletePostFromDb,
    ADMIN_EMAILS,
    onAuthStateChanged
} from "./firebase.js";

/* ==========================================================================
   CONFIGURACIÓN Y UTILIDADES
   ========================================================================== */

// Número de WhatsApp (formato internacional, sin "+") al que llegan los pedidos.
// Cámbialo aquí si el pedido debe ir a otro número (p. ej. 51933793291).
const STORE = {
    name: "Perfumes Luis",
    whatsapp: "51920700665",
    orderPrefix: "PL"
};

const LS = {
    cart: "polakoshop_cart",                 // se conserva la clave original del carrito
    categories: "perfumesluis_categories",   // respaldo local de categorías
    posts: "perfumesluis_posts"              // respaldo local de posts
};

const DEFAULT_CATEGORIES = ["Hombre", "Mujer", "Unisex"]; // solo se ofrecen si aún no existe ninguna

/* ==========================================================================
   VIDEO DE FONDO DEL BANNER PRINCIPAL (HERO)
   >>> PEGA AQUÍ LA URL DIRECTA DE TU VIDEO .mp4 (o .webm), entre las comillas. <<<
   Ejemplo: const HERO_VIDEO_URL = "https://midominio.com/videos/banner.mp4";
   - Debe ser un enlace directo al archivo de video (no una página de YouTube/TikTok).
   - Si lo dejas vacío (""), el banner muestra el degradado de la marca.
   - Recomendado: video corto (10-20 s), horizontal, de 1080p y menos de 8 MB.
   ========================================================================== */
const HERO_VIDEO_URL = "https://videotourl.com/videos/1797405296569-6909a9e5-dc58-452c-b5da-cbe778b7ba0f.mp4";

// Imagen por defecto para categorías sin portada (SVG interno, no hace ninguna descarga)
const DEFAULT_CATEGORY_COVER = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4A2A38"/><stop offset="1" stop-color="#1B0E15"/></linearGradient>' +
    '<radialGradient id="r" cx=".75" cy=".2" r=".7"><stop offset="0" stop-color="#B08A4E" stop-opacity=".35"/><stop offset="1" stop-color="#B08A4E" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="400" height="500" fill="url(#g)"/><rect width="400" height="500" fill="url(#r)"/>' +
    '<g fill="none" stroke="#E3CD9F" stroke-opacity=".55" stroke-width="3" stroke-linejoin="round">' +
    '<rect x="172" y="150" width="56" height="34" rx="6"/><rect x="186" y="184" width="28" height="20"/><rect x="130" y="204" width="140" height="170" rx="26"/></g></svg>'
);

// Reduce una imagen subida (canvas) y la devuelve como Base64 JPEG ligero, igual que las fotos de producto.
function fileToCoverDataUrl(file, maxWidth = 640, maxHeight = 800, quality = 0.75) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("El archivo no es una imagen válida."));
            img.onload = () => {
                const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const ctx = canvas.getContext("2d");
                ctx.fillStyle = "#fff"; // evita fondo negro en PNG con transparencia
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL("image/jpeg", quality));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

const isHttpUrl = (value) => {
    try { const u = new URL(value); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
};

// Escapa texto antes de insertarlo con innerHTML (evita inyección de HTML/JS)
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").trim().toLowerCase();
const money = (n) => `S/ ${(Number(n) || 0).toFixed(2)}`;

/* Compatibilidad: productos antiguos (1 imagen, 1 precio) y nuevos (images[] hasta 3, sizes[] por ml) */
const productImages = (p) => (Array.isArray(p.images) && p.images.length ? p.images : [p.imgUrl]).filter(Boolean).slice(0, 3);
const productSizes = (p) => Array.isArray(p.sizes) && p.sizes.length ? [...p.sizes].sort((x, y) => x.ml - y.ml) : [{ ml: null, price: Number(p.price) || 0 }];
const minPriceOf = (p) => Math.min(...productSizes(p).map(s => s.price));
const maxPriceOf = (p) => Math.max(...productSizes(p).map(s => s.price));
const priceRange = (p) => minPriceOf(p) === maxPriceOf(p) ? money(minPriceOf(p)) : `${money(minPriceOf(p))} – ${money(maxPriceOf(p))}`;
const stockOf = (p) => Number.isFinite(Number(p.stock)) && p.stock !== "" && p.stock != null ? Number(p.stock) : Infinity;
// Datos de pago: se muestran solo en el modal informativo y en el checkout
const PAY = {
    holder: "Luis Sleyter Vidal Antaurco",
    rows: [ // [etiqueta, valor que se copia, valor que se muestra]
        ["BCP Soles", "19137808465066", "19137808465066"],
        ["CCI", "00219113780846506651", "00219113780846506651"],
        ["Yape", "933793291", "933 793 291"],
        ["Yape y Plin", "920700665", "920 700 665"]
    ]
};
const SHIPPING_LIMA = 15; // S/ — envío a Lima. Shalom (provincias) se paga en agencia / por confirmar.

// Campos del formulario "Completa tus datos" (validación básica por campo)
const NAME_RE = /^[\p{L}][\p{L}\s'.-]+$/u;
const CHECKOUT_FIELDS = [
    { id: "name", label: "Nombre", ac: "given-name", test: NAME_RE, msg: "Escribe tu nombre." },
    { id: "lastName", label: "Apellidos", ac: "family-name", test: NAME_RE, msg: "Escribe tus apellidos." },
    { id: "phone", label: "Número de celular", type: "tel", digits: true, max: 9, ac: "tel-national", test: /^9\d{8}$/, msg: "Debe tener 9 dígitos y empezar con 9." },
    { id: "dni", label: "Número de DNI", digits: true, max: 8, test: /^\d{8}$/, msg: "El DNI tiene 8 dígitos." },
    { id: "province", label: "Provincia", ac: "address-level1", test: /^.{3,}$/, msg: "Indica la provincia." },
    { id: "district", label: "Distrito", ac: "address-level2", test: /^.{3,}$/, msg: "Indica el distrito." },
    { id: "address", label: "Dirección completa", full: true, ac: "street-address", test: /^.{8,}$/, msg: "Escribe calle, número y una referencia." },
    { id: "shalom", label: "Agencia Shalom donde recogerás", full: true, shalomOnly: true, test: /^.{3,}$/, msg: "Indica la agencia Shalom de destino." }
];

const readLS = (key, fallback = []) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
};
const writeLS = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn("localStorage no disponible:", e.message); }
};

/* --------------------------------------------------------------------------
   Detección de plataforma y URL de incrustación (embed) para el Panel de Posts
   -------------------------------------------------------------------------- */
function parseVideoUrl(raw) {
    let u;
    try { u = new URL(String(raw).trim()); } catch { return { ok: false }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false };

    const host = u.hostname.replace(/^(www\.|m\.)/, "").toLowerCase();
    const path = u.pathname;
    let m, id = null;

    // YouTube
    if (host === "youtu.be") id = path.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "music.youtube.com") {
        if (path === "/watch") id = u.searchParams.get("v");
        else if ((m = path.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/))) id = m[1];
    }
    if (id && /^[\w-]{11}$/.test(id)) {
        return {
            ok: true, platform: "youtube", label: "YouTube", url: u.href,
            embed: `https://www.youtube-nocookie.com/embed/${id}?rel=0&autoplay=1`,
            thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            vertical: path.startsWith("/shorts/")
        };
    }

    // TikTok (solo enlaces con ID de video; los enlaces cortos vm.tiktok.com se abren como enlace)
    if (host === "tiktok.com" && (m = path.match(/\/video\/(\d+)/))) {
        return { ok: true, platform: "tiktok", label: "TikTok", url: u.href, embed: `https://www.tiktok.com/embed/v2/${m[1]}`, vertical: true };
    }

    // Instagram
    if (host === "instagram.com" && (m = path.match(/\/(p|reel|reels|tv)\/([\w-]+)/))) {
        const kind = m[1] === "reels" ? "reel" : m[1];
        return { ok: true, platform: "instagram", label: "Instagram", url: u.href, embed: `https://www.instagram.com/${kind}/${m[2]}/embed`, vertical: true };
    }

    // Facebook
    if (host === "facebook.com" || host === "fb.watch" || host === "fb.com") {
        const isVideo = host === "fb.watch" || /\/(videos?|reels?|watch)(\/|$)/.test(path);
        const isPost = /\/posts\/|permalink|story\.php/.test(path + u.search);
        if (isVideo) {
            return { ok: true, platform: "facebook", label: "Facebook", url: u.href, embed: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u.href)}&show_text=false`, vertical: false };
        }
        if (isPost) {
            return { ok: true, platform: "facebook", label: "Facebook", url: u.href, embed: `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(u.href)}&show_text=true`, vertical: false };
        }
        return { ok: true, platform: "facebook", label: "Facebook", url: u.href };
    }

    // Enlace directo a archivo de video
    if (/\.(mp4|webm|ogg|mov|m4v)$/i.test(path)) {
        return { ok: true, platform: "video", label: "Video", url: u.href, direct: u.href };
    }

    // Cualquier otro enlace válido: se muestra vista previa con botón "Abrir enlace"
    return { ok: true, platform: "link", label: host, url: u.href };
}

class App {
    constructor() {
        this.products = [];
        this.categories = [];
        this.posts = [];
        this.cart = readLS(LS.cart);
        this.favorites = [];
        this.currentUser = null;
        this.isAdmin = false;
        this.authReady = false;
        this.priceCeiling = 500;
        this.io = null;
        // Estado del formulario de categorías (crear / editar) y su imagen de portada
        this.catForm = { editingId: null, detectedName: null, img: "" };
        
        // Estructura de filtros activos
        this.filters = {
            category: null,
            maxPrice: 500,
            searchQuery: "",
            sortBy: "newest"
        };

        this.init();
    }

    async init() {
        this.setupRouter();
        this.setupEventListeners();
        this.setupReveal();
        this.setupHeroVideo();
        this.updateCartUI();
        this.showSkeletons();

        // Posts y categorías: se pintan primero desde el respaldo local (instantáneo)
        this.categories = readLS(LS.categories);
        this.posts = readLS(LS.posts);
        this.renderPosts();

        // Escucha cambios de Auth (no espera a los productos: la carga va en paralelo)
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                this.currentUser = user;
                let profile = null;
                try { profile = await getUserProfile(user.uid); } catch (e) { console.warn(e.message); }
                const email = (user.email || "").toLowerCase();
                this.isAdmin = (profile && profile.role === "admin") || ADMIN_EMAILS.some(a => a.toLowerCase() === email);
                
                try { this.favorites = await getUserFavorites(user.uid); } catch (e) { this.favorites = []; }
                
                this.updateAuthUI(true, profile);
            } else {
                this.currentUser = null;
                this.isAdmin = false;
                this.favorites = [];
                this.updateAuthUI(false, null);
            }
            this.authReady = true;
            this.renderCatalog();
            this.renderHome();
            // Si se entró directo a #admin o #profile, reevaluar la ruta ahora que se conoce la sesión
            if (["#admin", "#profile", "#favorites"].includes(window.location.hash)) this.handleRoute?.();
        });

        // Carga paralela de productos, categorías y posts
        const productsP = this.loadProducts().then(() => { this.renderHome(); this.renderCatalog(); });
        const categoriesP = this.loadCategories();
        const postsP = this.loadPosts();
        await Promise.all([productsP, categoriesP, postsP]);

        // Con categorías y productos cargados, se refrescan los componentes que dependen de ambos
        this.renderFiltersSidebar();
        this.populateCategorySelect();
        this.renderHome();
        this.renderPosts();
    }

    /* ==========================================================================
       HERO: VIDEO DE FONDO (la URL se define en HERO_VIDEO_URL, al inicio del archivo)
       ========================================================================== */
    setupHeroVideo() {
        const video = document.getElementById("hero-video");
        if (!video) return;
        const media = video.closest(".hero-media");
        const url = (HERO_VIDEO_URL || "").trim();
        if (!url) return; // sin URL: se conserva el degradado de la marca

        const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        // Atributos necesarios para que iOS/Android permitan el autoplay
        video.muted = true;
        video.defaultMuted = true;
        video.loop = true;
        video.playsInline = true;
        if (reduceMotion) video.removeAttribute("autoplay"); // respeta "reducir movimiento": se queda en el primer cuadro

        video.addEventListener("loadeddata", () => media.classList.add("is-ready"), { once: true });
        video.addEventListener("error", () => {
            media.classList.remove("is-ready");
            console.warn("No se pudo cargar el video del banner. Revisa HERO_VIDEO_URL en app.js.");
        }, { once: true });

        video.src = url;
        if (reduceMotion) return;
        video.play().catch(() => { /* el navegador puede bloquearlo hasta la primera interacción */ });

        // Ahorra batería y datos: pausa el video cuando el banner no se ve (otra sección o fuera de pantalla)
        const hero = video.closest(".hero");
        if (hero && "IntersectionObserver" in window) {
            new IntersectionObserver(([entry]) => {
                if (entry.isIntersecting) video.play().catch(() => {});
                else video.pause();
            }, { threshold: 0.05 }).observe(hero);
        }
    }

    /* ==========================================================================
       SISTEMA DE ENRUTAMIENTO SPA
       ========================================================================== */
    setupRouter() {
        const handleRoute = () => {
            const hash = window.location.hash || "#home";
            const sectionId = `section-${hash.replace("#", "")}`;
            
            // Cerrar menú móvil al navegar
            document.getElementById("nav-menu").classList.remove("active");
            document.getElementById("menu-toggle").classList.remove("open");

            // Ocultar todas las secciones
            document.querySelectorAll(".app-section").forEach(sec => {
                sec.classList.remove("active");
            });

            // Activar la sección correspondiente (si no existe, se vuelve al inicio)
            const activeSection = document.getElementById(sectionId) || document.getElementById("section-home");
            activeSection.classList.add("active");
            window.scrollTo(0, 0);
            this.observeReveals(activeSection);

            // Actualizar enlaces de navegación activos
            document.querySelectorAll(".nav-link").forEach(link => {
                if (link.getAttribute("href") === hash) {
                    link.classList.add("active");
                } else {
                    link.classList.remove("active");
                }
            });

            // Lógica específica para cada sección al entrar
            if (hash === "#admin") {
                if (!this.authReady) return; // se reevalúa cuando Auth responde
                if (!this.isAdmin) {
                    this.showToast("Acceso restringido. Solo administradores.");
                    window.location.hash = "#home";
                } else {
                    this.loadAdminView();
                }
            } else if (hash === "#profile") {
                this.loadProfileView();
            } else if (hash === "#favorites") {
                this.renderFavorites();
            }
        };

        this.handleRoute = handleRoute;
        window.addEventListener("hashchange", handleRoute);
        window.addEventListener("load", handleRoute);
    }

    /* ==========================================================================
       ANIMACIONES DE ENTRADA (IntersectionObserver)
       ========================================================================== */
    setupReveal() {
        if (!("IntersectionObserver" in window)) return;
        this.io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("in");
                    this.io.unobserve(entry.target);
                }
            });
        }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });
        this.observeReveals();
    }

    observeReveals(root = document) {
        root.querySelectorAll(".reveal:not(.in)").forEach((el) => {
            if (this.io) this.io.observe(el); else el.classList.add("in");
        });
    }

    /* ==========================================================================
       MANEJADORES DE EVENTOS DE INTERFAZ
       ========================================================================== */
    setupEventListeners() {
        const searchOverlay = document.getElementById("search-overlay");
        const sidebar = document.getElementById("catalog-sidebar");
        const paymentModal = document.getElementById("payment-modal");
        const menuToggle = document.getElementById("menu-toggle");
        const navMenu = document.getElementById("nav-menu");

        // Toggle Menú Móvil
        menuToggle.addEventListener("click", () => {
            const open = navMenu.classList.toggle("active");
            menuToggle.classList.toggle("open", open);
            menuToggle.setAttribute("aria-expanded", String(open));
        });

        // Buscador Global
        document.getElementById("search-trigger").addEventListener("click", () => {
            searchOverlay.classList.add("active");
            document.getElementById("global-search-input").focus();
        });
        document.getElementById("close-search").addEventListener("click", () => {
            searchOverlay.classList.remove("active");
        });

        let searchTimer;
        document.getElementById("global-search-input").addEventListener("input", (e) => {
            const value = e.target.value.toLowerCase();
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                this.filters.searchQuery = value;
                this.renderCatalog();
                if (window.location.hash !== "#catalog") {
                    window.location.hash = "#catalog";
                }
            }, 150);
        });

        // Sidebar de Filtros (Filtros Móviles)
        document.getElementById("mobile-filter-btn").addEventListener("click", () => {
            sidebar.classList.add("active");
        });
        document.getElementById("close-filters-btn").addEventListener("click", () => {
            sidebar.classList.remove("active");
        });

        // Eventos de Filtro en Catálogo
        const range = document.getElementById("price-range");
        const rangeVal = document.getElementById("price-range-val");
        let rangeFrame = 0;
        range.addEventListener("input", (e) => {
            rangeVal.innerText = `S/ ${e.target.value}`;
            this.filters.maxPrice = parseFloat(e.target.value);
            cancelAnimationFrame(rangeFrame);
            rangeFrame = requestAnimationFrame(() => this.renderCatalog());
        });

        document.getElementById("sort-select").addEventListener("change", (e) => {
            this.filters.sortBy = e.target.value;
            this.renderCatalog();
        });

        document.getElementById("clear-filters").addEventListener("click", () => {
            this.clearFilters();
        });

        // Eventos del Carrito de Compras
        document.getElementById("cart-trigger").addEventListener("click", () => {
            window.location.hash = "#cart";
        });
        document.getElementById("clear-cart-btn").addEventListener("click", () => {
            this.clearCart();
        });

        // Abrir Modal de Pagos
        document.getElementById("checkout-btn").addEventListener("click", () => {
            this.openCheckout();
        });

        // Eventos internos del Modal de Pago
        document.getElementById("close-payment-modal").addEventListener("click", () => {
            paymentModal.classList.remove("active");
        });
        paymentModal.addEventListener("click", (e) => {
            if (e.target === paymentModal) paymentModal.classList.remove("active");
        });

        

        // Botones "Copiar" (cuentas y teléfonos) — delegación global
        document.addEventListener("click", async (e) => {
            const btn = e.target.closest("[data-copy]");
            if (!btn) return;
            const text = btn.dataset.copy;
            try {
                await navigator.clipboard.writeText(text);
            } catch {
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.style.cssText = "position:fixed;opacity:0;";
                document.body.appendChild(ta);
                ta.select();
                try { document.execCommand("copy"); } catch (err) { /* sin portapapeles */ }
                ta.remove();
            }
            btn.classList.add("copied");
            this.showToast(`Copiado: ${text}`);
            setTimeout(() => btn.classList.remove("copied"), 1500);
        });

        // Tecla Escape: cierra buscador, modal, filtros y menú móvil
        document.addEventListener("keydown", (e) => {
            if (e.key !== "Escape") return;
            searchOverlay.classList.remove("active");
            paymentModal.classList.remove("active");
            sidebar.classList.remove("active");
            this.closeProductModal();
            this.closeInfoModal();
            navMenu.classList.remove("active");
            menuToggle.classList.remove("open");
        });

        // Eventos de Autenticación
        document.getElementById("go-to-register").addEventListener("click", (e) => {
            e.preventDefault();
            document.getElementById("login-card").classList.add("hidden");
            document.getElementById("register-card").classList.remove("hidden");
        });

        document.getElementById("go-to-login").addEventListener("click", (e) => {
            e.preventDefault();
            document.getElementById("register-card").classList.add("hidden");
            document.getElementById("login-card").classList.remove("hidden");
        });

        document.getElementById("login-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = document.getElementById("login-email").value;
            const pass = document.getElementById("login-password").value;
            try {
                await loginUser(email, pass);
                this.showToast("¡Inicio de sesión exitoso!");
            } catch (err) {
                this.showToast(`Error: ${err.message}`);
            }
        });

        document.getElementById("register-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const name = document.getElementById("register-name").value;
            const email = document.getElementById("register-email").value;
            const pass = document.getElementById("register-password").value;
            try {
                await signUpUser(email, pass, name);
                this.showToast("¡Registro de cuenta completado!");
            } catch (err) {
                this.showToast(`Error: ${err.message}`);
            }
        });

        document.getElementById("logout-btn").addEventListener("click", async () => {
            try {
                await logoutUser();
                this.showToast("Sesión cerrada.");
                window.location.hash = "#home";
            } catch (err) {
                this.showToast("Error al cerrar sesión");
            }
        });

        // Formularios del Perfil
        document.getElementById("edit-profile-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const name = document.getElementById("edit-name").value;
            const photo = document.getElementById("edit-photo-url").value;
            try {
                await updateUserData(name, photo);
                this.showToast("Perfil actualizado correctamente");
                this.loadProfileView();
            } catch (err) {
                this.showToast(`Error: ${err.message}`);
            }
        });

        document.getElementById("change-password-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const newPass = document.getElementById("new-password").value;
            try {
                await changeUserPassword(newPass);
                this.showToast("Contraseña actualizada con éxito");
                e.target.reset();
            } catch (err) {
                this.showToast(`Error: ${err.message}`);
            }
        });

        // Tabs del Perfil
        document.querySelectorAll(".profile-tab").forEach(tab => {
            tab.addEventListener("click", (e) => {
                document.querySelectorAll(".profile-tab").forEach(t => t.classList.remove("active"));
                document.querySelectorAll(".profile-tab-content").forEach(c => c.classList.remove("active"));
                
                e.currentTarget.classList.add("active");
                document.getElementById(`tab-${e.currentTarget.dataset.tab}`).classList.add("active");
            });
        });

        // Eventos del Panel Admin (Tabs de control interno)
        document.querySelectorAll(".admin-tab-btn").forEach(btn => {
            btn.addEventListener("click", (e) => {
                document.querySelectorAll(".admin-tab-btn").forEach(b => b.classList.remove("active"));
                document.querySelectorAll(".admin-tab-pane").forEach(p => p.classList.remove("active"));

                e.currentTarget.classList.add("active");
                document.getElementById(`admin-tab-${e.currentTarget.dataset.adminTab}`).classList.add("active");
            });
        });

        this.setupProductForm();
        this.setupCheckoutForm();
        this.setupProductModal();
        this.setupInfoModal();

        /* ==========================================================
           NUEVO: CATEGORÍAS DESDE EL ADMIN (con imagen de portada)
           ========================================================== */
        const catForm = document.getElementById("category-form");
        const catName = document.getElementById("category-name");
        const catFile = document.getElementById("category-img-file");
        const catUrl = document.getElementById("category-img-url");
        const catHint = document.getElementById("category-img-hint");
        const catClear = document.getElementById("category-img-clear");
        const catSubmit = document.getElementById("submit-category-btn");

        // El nombre se refleja en vivo en la vista previa de la tarjeta
        catName.addEventListener("input", () => this.updateCategoryPreview());

        // Opción 1: subir un archivo (se reduce y se guarda como Base64, igual que las fotos de producto)
        catFile.addEventListener("change", async () => {
            const file = catFile.files[0];
            if (!file) return;
            if (!file.type.startsWith("image/")) {
                this.showToast("Selecciona un archivo de imagen.");
                catFile.value = "";
                return;
            }
            try {
                this.catForm.img = await fileToCoverDataUrl(file);
                catUrl.value = "";
                catHint.className = "field-hint ok";
                catHint.textContent = "Imagen lista y optimizada.";
                this.updateCategoryPreview();
            } catch (err) {
                catFile.value = "";
                this.showToast(err.message);
            }
        });

        // Opción 2: pegar la URL de una imagen
        catUrl.addEventListener("input", () => {
            const value = catUrl.value.trim();
            catHint.className = "field-hint";
            if (!value) {
                catHint.textContent = "";
                if (isHttpUrl(this.catForm.img)) this.catForm.img = ""; // solo se limpia si la imagen actual venía de una URL
                this.updateCategoryPreview();
                return;
            }
            if (!isHttpUrl(value)) {
                catHint.textContent = "La URL no es válida. Debe empezar con https://";
                catHint.classList.add("bad");
                return;
            }
            catFile.value = "";
            this.catForm.img = value;
            this.updateCategoryPreview();
        });

        catClear.addEventListener("click", () => {
            this.catForm.img = "";
            catFile.value = "";
            catUrl.value = "";
            catHint.textContent = "";
            this.updateCategoryPreview();
        });

        document.getElementById("category-cancel-btn").addEventListener("click", () => this.resetCategoryForm());

        catForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const name = catName.value.trim().replace(/\s+/g, " ");
            const imgUrl = this.catForm.img || "";
            const { editingId, detectedName } = this.catForm;
            const editingStored = editingId ? this.categories.find(c => c.id === editingId) : null;
            const ownName = editingStored ? editingStored.name : detectedName;

            if (name.length < 2) {
                this.showToast("Escribe un nombre de al menos 2 caracteres.");
                return;
            }
            // Duplicados: se ignora la propia categoría cuando se está editando
            if (this.getAllCategoryNames().some(n => norm(n) === norm(name) && norm(n) !== norm(ownName))) {
                this.showToast("Esa categoría ya existe.");
                return;
            }

            catSubmit.disabled = true;
            try {
                if (editingStored) {
                    await this.updateCategory(editingStored, { name, imgUrl });
                    this.showToast("Categoría actualizada");
                } else {
                    const { remote } = await this.addCategory(name, imgUrl);
                    this.showToast(remote ? "Categoría creada" : "Categoría guardada en este dispositivo (se sincronizará al reconectar)");
                }
                this.resetCategoryForm();
                this.refreshCategoryViews();
            } catch (err) {
                this.showToast(`No se pudo guardar la categoría: ${err.message}`);
            } finally {
                catSubmit.disabled = false;
            }
        });

        this.updateCategoryPreview();

        /* ==========================================================
           NUEVO: PANEL DE POSTS (URL DE VIDEO)
           ========================================================== */
        const postUrl = document.getElementById("post-url");
        const postHint = document.getElementById("post-url-hint");
        postUrl.addEventListener("input", () => {
            const value = postUrl.value.trim();
            postHint.className = "field-hint";
            if (!value) { postHint.textContent = ""; return; }
            const info = parseVideoUrl(value);
            if (!info.ok) {
                postHint.textContent = "La URL no es válida. Debe empezar con https://";
                postHint.classList.add("bad");
            } else if (info.embed || info.direct) {
                postHint.textContent = `Detectado: ${info.label}. Se podrá reproducir en la web.`;
                postHint.classList.add("ok");
            } else {
                postHint.textContent = "Este enlace no se puede incrustar; se mostrará con el botón «Abrir enlace».";
            }
        });

        document.getElementById("post-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const info = parseVideoUrl(postUrl.value);
            if (!info.ok) {
                this.showToast("La URL no es válida. Revisa que empiece con https://");
                return;
            }
            if (this.posts.some(p => p.url === info.url)) {
                this.showToast("Ese video ya está publicado.");
                return;
            }

            const { remote } = await this.addPost({ url: info.url, platform: info.platform });
            postUrl.value = "";
            postHint.textContent = "";
            this.showToast(remote ? "Post publicado" : "Post guardado en este dispositivo (se sincronizará al reconectar)");
            this.renderPosts();
        });
    }

    /* ==========================================================================
       RESPALDO LOCAL + SINCRONIZACIÓN (categorías y posts)
       Firebase es la fuente principal. Si falla la red o los permisos, el dato se
       guarda en localStorage (marcado localOnly) y se sube en la siguiente carga.
       ========================================================================== */
    async loadSynced(lsKey, fetchRemote, createRemote, same) {
        const local = readLS(lsKey);
        let result = local;
        try {
            const remote = await fetchRemote();
            const pending = [];
            for (const item of local.filter(i => i.localOnly)) {
                if (remote.some(r => same(r, item))) continue;
                try {
                    const { id, localOnly, ...data } = item;
                    const newId = await createRemote(data);
                    remote.push({ ...data, id: newId });
                } catch {
                    pending.push(item);
                }
            }
            result = [...remote, ...pending];
        } catch (err) {
            console.warn(`Usando respaldo local (${lsKey}):`, err.message);
        }
        writeLS(lsKey, result);
        return result;
    }

    async saveItem(listName, lsKey, data, createRemote) {
        const item = { ...data, createdAt: new Date().toISOString() };
        let remote = true;
        try {
            item.id = await createRemote(item);
        } catch (err) {
            console.warn("Guardado remoto falló, se usa respaldo local:", err.message);
            remote = false;
            item.id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            item.localOnly = true;
        }
        this[listName] = [item, ...this[listName]];
        writeLS(lsKey, this[listName]);
        return { remote, item };
    }

    async removeItem(listName, lsKey, item, deleteRemote) {
        if (!item.localOnly) await deleteRemote(item.id);
        this[listName] = this[listName].filter(x => x.id !== item.id);
        writeLS(lsKey, this[listName]);
    }

    /* ---------------------------- CATEGORÍAS ---------------------------- */
    async loadCategories() {
        this.categories = await this.loadSynced(
            LS.categories,
            getAllCategoriesFromDb,
            (d) => createCategoryInDb(d),
            (a, b) => norm(a.name) === norm(b.name)
        );
    }

    // imgUrl = portada (URL https o imagen Base64). Vacío = se usa el respaldo automático.
    addCategory(name, imgUrl = "") {
        return this.saveItem("categories", LS.categories, { name, imgUrl }, (d) => createCategoryInDb(d));
    }

    // Edita una categoría ya guardada (nombre y/o portada)
    async updateCategory(stored, changes) {
        if (!stored.localOnly) await updateCategoryInDb(stored.id, changes);
        this.categories = this.categories.map(c => c.id === stored.id ? { ...c, ...changes } : c);
        writeLS(LS.categories, this.categories);
    }

    // Lista ordenada de imágenes candidatas: portada → foto de un producto de la categoría → imagen por defecto
    getCategoryCoverSources(name) {
        const stored = this.categories.find(c => norm(c.name) === norm(name));
        const sample = this.products.find(p => norm(p.category) === norm(name) && p.imgUrl);
        return [stored && stored.imgUrl, sample && sample.imgUrl, DEFAULT_CATEGORY_COVER].filter(Boolean);
    }

    // Asigna la primera imagen válida; si una falla al cargar, pasa automáticamente a la siguiente
    applyCoverSources(img, sources) {
        let i = 0;
        img.addEventListener("error", () => { if (i < sources.length - 1) img.src = sources[++i]; });
        img.src = sources[0];
    }

    /* ---- Formulario de categorías (crear / editar) ---- */
    updateCategoryPreview() {
        const img = document.getElementById("category-preview-img");
        const nameEl = document.getElementById("category-preview-name");
        const clearBtn = document.getElementById("category-img-clear");
        const nameInput = document.getElementById("category-name");
        if (!img || !nameEl) return;

        const src = this.catForm.img || DEFAULT_CATEGORY_COVER;
        if (img.dataset.src !== src) {
            img.dataset.src = src;
            img.onerror = () => {
                img.onerror = null;
                img.dataset.src = DEFAULT_CATEGORY_COVER;
                img.src = DEFAULT_CATEGORY_COVER;
                const hint = document.getElementById("category-img-hint");
                if (hint && this.catForm.img) {
                    hint.className = "field-hint bad";
                    hint.textContent = "No se pudo cargar esa imagen. Revisa que la URL sea pública y directa.";
                }
            };
            img.src = src;
        }
        nameEl.textContent = (nameInput && nameInput.value.trim()) || "Nombre de la categoría";
        if (clearBtn) clearBtn.classList.toggle("hidden", !this.catForm.img);
    }

    resetCategoryForm() {
        this.catForm = { editingId: null, detectedName: null, img: "" };
        const nameInput = document.getElementById("category-name");
        document.getElementById("category-form").reset();
        nameInput.readOnly = false;
        document.getElementById("category-name-hint").textContent = "";
        const hint = document.getElementById("category-img-hint");
        hint.className = "field-hint";
        hint.textContent = "";
        document.getElementById("category-form-title").textContent = "Agregar categoría";
        document.getElementById("submit-category-btn").textContent = "Crear categoría";
        document.getElementById("category-cancel-btn").classList.add("hidden");
        this.updateCategoryPreview();
    }

    startEditCategory(name) {
        const stored = this.categories.find(c => norm(c.name) === norm(name));
        const count = this.products.filter(p => norm(p.category) === norm(name)).length;
        const nameInput = document.getElementById("category-name");
        const nameHint = document.getElementById("category-name-hint");
        const urlInput = document.getElementById("category-img-url");
        const hint = document.getElementById("category-img-hint");

        this.catForm = {
            editingId: stored ? stored.id : null,
            detectedName: stored ? null : name,
            img: (stored && stored.imgUrl) || ""
        };

        nameInput.value = name;
        // Los productos guardan la categoría por nombre: si ya tiene productos, solo se cambia la portada
        nameInput.readOnly = count > 0;
        nameHint.textContent = count > 0 ? "El nombre no se puede cambiar mientras la categoría tenga productos; sí puedes cambiar la portada." : "";
        document.getElementById("category-img-file").value = "";
        urlInput.value = isHttpUrl(this.catForm.img) ? this.catForm.img : "";
        hint.className = "field-hint";
        hint.textContent = "";

        document.getElementById("category-form-title").textContent = "Editar categoría";
        document.getElementById("submit-category-btn").textContent = stored ? "Guardar cambios" : "Guardar categoría";
        document.getElementById("category-cancel-btn").classList.remove("hidden");
        this.updateCategoryPreview();

        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("category-form-title").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }

    // Categorías guardadas + categorías detectadas en productos existentes (nada se pierde)
    getAllCategoryNames() {
        const map = new Map();
        this.categories.forEach(c => { if (c.name) map.set(norm(c.name), c.name); });
        this.products.forEach(p => { if (p.category && !map.has(norm(p.category))) map.set(norm(p.category), p.category); });
        return [...map.values()].sort((a, b) => a.localeCompare(b, "es"));
    }

    refreshCategoryViews() {
        this.renderAdminCategories();
        this.renderFiltersSidebar();
        this.populateCategorySelect();
        this.renderHome();
    }

    populateCategorySelect(selected) {
        const select = document.getElementById("product-category");
        if (!select) return;
        const current = selected ?? select.value;
        const names = this.getAllCategoryNames();
        const options = names.length ? names : DEFAULT_CATEGORIES;
        select.innerHTML = options.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
        const match = options.find(n => norm(n) === norm(current));
        if (match) select.value = match;
    }

    renderAdminCategories() {
        const list = document.getElementById("categories-list");
        if (!list) return;
        const names = this.getAllCategoryNames();
        list.innerHTML = "";

        if (names.length === 0) {
            list.innerHTML = `<li class="cat-row"><span class="field-hint">Todavía no hay categorías. Crea la primera arriba.</span></li>`;
            return;
        }

        names.forEach((name) => {
            const stored = this.categories.find(c => norm(c.name) === norm(name));
            const count = this.products.filter(p => norm(p.category) === norm(name)).length;
            const li = document.createElement("li");
            li.className = "cat-row";
            li.innerHTML = `
                <div class="cat-row-main">
                    <img class="cat-thumb" alt="" width="56" height="70" loading="lazy" decoding="async">
                    <div>
                        <strong>${esc(name)}</strong>
                        <div class="cat-meta">
                            <span class="chip">${count} ${count === 1 ? "producto" : "productos"}</span>
                            ${stored ? (stored.localOnly ? '<span class="chip warn">Solo en este dispositivo</span>' : '<span class="chip gold">Guardada</span>') : '<span class="chip">Detectada en productos</span>'}
                            ${stored && !stored.imgUrl ? '<span class="chip">Sin portada</span>' : ''}
                        </div>
                    </div>
                </div>
                <div class="cat-actions"></div>
            `;
            this.applyCoverSources(li.querySelector(".cat-thumb"), this.getCategoryCoverSources(name));
            const actions = li.querySelector(".cat-actions");

            const edit = document.createElement("button");
            edit.type = "button";
            edit.className = "btn btn-outline btn-sm";
            edit.textContent = "Editar";
            edit.addEventListener("click", () => this.startEditCategory(name));
            actions.appendChild(edit);

            if (!stored) {
                const reg = document.createElement("button");
                reg.className = "btn btn-outline btn-sm";
                reg.textContent = "Registrar";
                reg.addEventListener("click", async () => {
                    await this.addCategory(name);
                    this.showToast("Categoría registrada");
                    this.refreshCategoryViews();
                });
                actions.appendChild(reg);
            } else if (count === 0) {
                const del = document.createElement("button");
                del.className = "btn btn-danger btn-sm";
                del.textContent = "Eliminar";
                del.addEventListener("click", async () => {
                    if (!confirm(`¿Eliminar la categoría "${name}"?`)) return;
                    try {
                        await this.removeItem("categories", LS.categories, stored, deleteCategoryFromDb);
                        if (this.filters.category && norm(this.filters.category) === norm(name)) this.filters.category = null;
                        if (this.catForm.editingId === stored.id) this.resetCategoryForm();
                        this.showToast("Categoría eliminada");
                        this.refreshCategoryViews();
                        this.renderCatalog();
                    } catch (err) {
                        this.showToast(`No se pudo eliminar: ${err.message}`);
                    }
                });
                actions.appendChild(del);
            } else {
                const used = document.createElement("span");
                used.className = "field-hint";
                used.textContent = "En uso";
                actions.appendChild(used);
            }
            list.appendChild(li);
        });
    }

    /* ------------------------------- POSTS ------------------------------- */
    async loadPosts() {
        const list = await this.loadSynced(
            LS.posts,
            getAllPostsFromDb,
            (d) => createPostInDb(d),
            (a, b) => a.url === b.url
        );
        this.posts = list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        this.renderPosts();
    }

    addPost(data) {
        return this.saveItem("posts", LS.posts, data, (d) => createPostInDb(d));
    }

    async deletePost(post) {
        if (!confirm("¿Eliminar este post de la web?")) return;
        try {
            await this.removeItem("posts", LS.posts, post, deletePostFromDb);
            this.showToast("Post eliminado");
            this.renderPosts();
        } catch (err) {
            this.showToast(`No se pudo eliminar: ${err.message}`);
        }
    }

    buildPostCard(post, admin = false) {
        const info = parseVideoUrl(post.url);
        const label = info.ok ? info.label : "Enlace";
        const card = document.createElement("article");
        card.className = "post-card reveal";

        const playable = info.ok && (info.embed || info.direct);
        let media;
        if (playable) {
            media = `
                <div class="post-media${info.vertical ? " vertical" : ""}">
                    ${info.thumb ? `<img class="post-thumb" src="${esc(info.thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}
                    <span class="post-badge">${esc(label)}</span>
                    <button type="button" class="post-play" aria-label="Reproducir video de ${esc(label)}"><svg width="26" height="26"><use href="#i-play"/></svg></button>
                </div>`;
        } else {
            media = `
                <div class="post-media">
                    <span class="post-badge">${esc(label)}</span>
                    ${info.ok
                        ? `<a class="post-link-tile" href="${esc(info.url)}" target="_blank" rel="noopener noreferrer"><svg width="34" height="34"><use href="#i-external"/></svg><span>Ver en ${esc(label)}</span></a>`
                        : `<span class="post-link-tile">Enlace no válido</span>`}
                </div>`;
        }

        const date = post.createdAt ? new Date(post.createdAt).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" }) : "";
        card.innerHTML = `
            ${media}
            <div class="post-body">
                <h3 class="post-title">Video de ${esc(label)}</h3>
                <span class="post-date">${esc(date)}${post.localOnly ? " · solo en este dispositivo" : ""}</span>
                <div class="post-actions">
                    ${info.ok ? `<a class="btn btn-outline btn-sm" href="${esc(info.url)}" target="_blank" rel="noopener noreferrer">Abrir enlace</a>` : ""}
                    ${admin ? `<button type="button" class="btn btn-danger btn-sm post-del">Eliminar</button>` : ""}
                </div>
            </div>`;

        // Carga diferida: el reproductor solo se crea al pulsar play (no pesa en la carga inicial)
        const playBtn = card.querySelector(".post-play");
        if (playBtn) {
            playBtn.addEventListener("click", () => {
                const mediaEl = card.querySelector(".post-media");
                mediaEl.querySelector(".post-thumb")?.remove();
                playBtn.remove();
                let player;
                if (info.direct) {
                    player = document.createElement("video");
                    player.src = info.direct;
                    player.controls = true;
                    player.autoplay = true;
                    player.playsInline = true;
                    player.preload = "metadata";
                } else {
                    player = document.createElement("iframe");
                    player.src = info.embed;
                    player.title = `Video de ${label}`;
                    player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
                    player.allowFullscreen = true;
                    player.referrerPolicy = "strict-origin-when-cross-origin";
                    player.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-presentation allow-popups-to-escape-sandbox");
                }
                mediaEl.appendChild(player);
                const note = document.createElement("p");
                note.className = "post-note";
                note.textContent = "¿No carga? Algunas plataformas bloquean la vista previa: usa «Abrir enlace».";
                card.querySelector(".post-body").appendChild(note);
            });
        }

        if (admin) card.querySelector(".post-del")?.addEventListener("click", () => this.deletePost(post));
        return card;
    }

    renderPosts() {
        const posts = this.posts;

        // Teaser en Inicio (últimos 3)
        const homeGrid = document.getElementById("home-posts");
        const homeSection = document.getElementById("home-posts-section");
        if (homeGrid && homeSection) {
            homeGrid.replaceChildren(...posts.slice(0, 3).map(p => this.buildPostCard(p)));
            homeSection.classList.toggle("hidden", posts.length === 0);
        }

        // Sección pública "Contenido"
        const grid = document.getElementById("content-posts-grid");
        const empty = document.getElementById("content-empty-state");
        if (grid && empty) {
            grid.replaceChildren(...posts.map(p => this.buildPostCard(p)));
            grid.classList.toggle("hidden", posts.length === 0);
            empty.classList.toggle("hidden", posts.length !== 0);
        }

        this.renderAdminPosts();
        this.observeReveals();
    }

    renderAdminPosts() {
        const list = document.getElementById("admin-posts-list");
        if (!list) return;
        if (this.posts.length === 0) {
            list.innerHTML = `<p class="field-hint">Aún no has publicado posts. Pega una URL arriba.</p>`;
            return;
        }
        list.replaceChildren(...this.posts.map(p => this.buildPostCard(p, true)));
    }

    /* ==========================================================================
       CONECTIVIDAD DE DATOS (PRODUCTOS & RENDERIZADO GENERAL)
       ========================================================================== */
    showSkeletons() {
        const sk = (n) => Array.from({ length: n }, () =>
            `<div class="product-card skeleton"><div class="sk-img"></div><div class="sk-line"></div><div class="sk-line short"></div></div>`).join("");
        document.getElementById("featured-products").innerHTML = sk(4);
        document.getElementById("catalog-products-grid").innerHTML = sk(6);
    }

    async loadProducts() {
        try {
            this.products = await getAllProducts();
            this.updatePriceCeiling();
            this.renderFiltersSidebar();
        } catch (err) {
            this.showToast("Error al obtener catálogo de productos.");
        }
    }

    // El filtro de precio se adapta si hay perfumes que cuestan más de S/ 500
    updatePriceCeiling() {
        const max = this.products.reduce((m, p) => Math.max(m, maxPriceOf(p)), 0);
        const ceiling = Math.max(500, Math.ceil(max / 50) * 50);
        if (ceiling === this.priceCeiling) return;
        const wasAtMax = this.filters.maxPrice >= this.priceCeiling;
        this.priceCeiling = ceiling;
        const range = document.getElementById("price-range");
        range.max = ceiling;
        if (wasAtMax) {
            this.filters.maxPrice = ceiling;
            range.value = ceiling;
            document.getElementById("price-range-val").innerText = `S/ ${ceiling}`;
        }
    }

    renderFiltersSidebar() {
        const cats = ["Todos", ...this.getAllCategoryNames()];
        const container = document.getElementById("filter-categories-container");
        const frag = document.createDocumentFragment();

        cats.forEach(cat => {
            const label = document.createElement("label");
            label.className = "filter-checkbox-label";

            const input = document.createElement("input");
            input.type = "radio";
            input.name = "cat-filter";
            input.value = cat;
            input.checked = (cat === "Todos" && !this.filters.category) || (this.filters.category && norm(this.filters.category) === norm(cat));

            const span = document.createElement("span");
            span.textContent = cat;
            label.append(input, span);

            input.addEventListener("change", (e) => {
                this.filters.category = e.target.value === "Todos" ? null : e.target.value;
                this.renderCatalog();
            });

            frag.appendChild(label);
        });
        container.replaceChildren(frag);
    }

    selectCategory(name) {
        this.filters.category = name;
        this.renderFiltersSidebar();
        window.location.hash = "#catalog";
        this.renderCatalog();
    }

    renderHome() {
        // Categorías: creadas en el Admin + detectadas en productos. Cada tarjeta muestra su portada;
        // si no tiene, usa la foto de un producto de esa categoría y, en último caso, una imagen por defecto.
        const catsGrid = document.getElementById("home-categories");
        const catsSection = catsGrid.closest(".section-container");
        const names = this.getAllCategoryNames();
        catsSection.classList.toggle("hidden", names.length === 0);

        const catFrag = document.createDocumentFragment();
        names.forEach((name, i) => {
            const div = document.createElement("div");
            div.className = "category-card reveal";
            div.tabIndex = 0;
            div.setAttribute("role", "button");
            div.setAttribute("aria-label", `Ver categoría ${name}`);
            div.style.setProperty("--i", Math.min(i, 8));
            div.innerHTML = `
                <div class="category-overlay">
                    <span class="category-name">${esc(name)}</span>
                    <span class="category-cta">Ver perfumes</span>
                </div>
            `;
            const img = document.createElement("img");
            img.className = "category-img";
            img.alt = "";
            img.loading = "lazy";
            img.decoding = "async";
            this.applyCoverSources(img, this.getCategoryCoverSources(name));
            div.prepend(img);

            div.addEventListener("click", () => this.selectCategory(name));
            div.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.selectCategory(name); }
            });
            catFrag.appendChild(div);
        });
        catsGrid.replaceChildren(catFrag);

        // Productos Destacados (Últimos 4 agregados)
        const featuredContainer = document.getElementById("featured-products");
        const sorted = [...this.products]
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .slice(0, 4);

        const frag = document.createDocumentFragment();
        sorted.forEach((p, i) => frag.appendChild(this.buildProductCard(p, i)));
        featuredContainer.replaceChildren(frag);

        this.observeReveals();
    }

    renderCatalog() {
        const grid = document.getElementById("catalog-products-grid");
        const countLabel = document.getElementById("products-count-label");
        const emptyState = document.getElementById("catalog-empty-state");

        // Filtrar
        let filtered = this.products.filter(p => {
            const matchesCat = !this.filters.category || norm(p.category) === norm(this.filters.category);
            const matchesPrice = p.price <= this.filters.maxPrice;
            const matchesSearch = !this.filters.searchQuery || 
                String(p.name).toLowerCase().includes(this.filters.searchQuery) || 
                String(p.category).toLowerCase().includes(this.filters.searchQuery);
            return matchesCat && matchesPrice && matchesSearch;
        });

        // Ordenar
        if (this.filters.sortBy === "newest") {
            filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        } else if (this.filters.sortBy === "price-asc") {
            filtered.sort((a, b) => a.price - b.price);
        } else if (this.filters.sortBy === "price-desc") {
            filtered.sort((a, b) => b.price - a.price);
        } else if (this.filters.sortBy === "popular") {
            filtered.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
        }

        countLabel.innerText = `${filtered.length} ${filtered.length === 1 ? "perfume encontrado" : "perfumes encontrados"}`;

        if (filtered.length === 0) {
            grid.replaceChildren();
            emptyState.classList.remove("hidden");
            grid.classList.add("hidden");
        } else {
            emptyState.classList.add("hidden");
            grid.classList.remove("hidden");
            const frag = document.createDocumentFragment();
            filtered.forEach((p, i) => frag.appendChild(this.buildProductCard(p, i)));
            grid.replaceChildren(frag);
        }
        this.observeReveals(grid);
    }

    /* ---- Datos de pago (checkout + modal informativo) y modal "Cantidades y Rendimiento" ---- */
    payDataHtml() {
        const rows = PAY.rows.map(([label, copy, shown]) => `
            <div class="pay-row">
                <div><span class="pay-label">${esc(label)}</span><span class="pay-value">${esc(shown)}</span></div>
                <button type="button" class="copy-btn" data-copy="${esc(copy)}" aria-label="Copiar ${esc(label)}"><svg width="14" height="14"><use href="#i-copy"/></svg>Copiar</button>
            </div>`).join("");
        return `<div class="pay-data"><div class="pay-holder"><span class="pay-label">Titular</span><strong>${esc(PAY.holder)}</strong></div>${rows}<p class="pay-note">Después de pagar, envíanos tu comprobante por WhatsApp.</p></div>`;
    }

    setupInfoModal() {
        document.querySelectorAll(".js-pay-data").forEach(el => { el.innerHTML = this.payDataHtml(); });
        const m = document.getElementById("info-modal");
        document.querySelectorAll("[data-open-info]").forEach(b => b.addEventListener("click", () => {
            this._infoFocus = document.activeElement;
            m.classList.add("active");
            document.body.style.overflow = "hidden";
            document.getElementById("info-close").focus();
        }));
        document.getElementById("info-close").addEventListener("click", () => this.closeInfoModal());
        m.addEventListener("click", (e) => { if (e.target === m) this.closeInfoModal(); });
    }

    closeInfoModal() {
        const m = document.getElementById("info-modal");
        if (!m || !m.classList.contains("active")) return;
        m.classList.remove("active");
        document.body.style.overflow = "";
        this._infoFocus?.focus?.();
    }

    getBadges(p) {
        const b = [], stock = stockOf(p);
        if (stock <= 0) b.push(["sold", "Agotado"]);
        else if (stock <= 5) b.push(["low", "Últimas unidades"]);
        if ((p.salesCount || 0) >= 5) b.push(["hot", "Más vendido"]);
        if (p.createdAt && Date.now() - new Date(p.createdAt) < 30 * 864e5) b.push(["new", "Nuevo"]);
        return b.slice(0, 2);
    }

    buildProductCard(product, index = 0) {
        const card = document.createElement("div");
        const out = stockOf(product) <= 0;
        card.className = "product-card reveal" + (out ? " is-sold" : "");
        card.style.setProperty("--i", Math.min(index % 8, 7));

        const isFav = this.favorites.includes(product.id), imgs = productImages(product), sizes = productSizes(product);
        let sel = 0;
        const badges = this.getBadges(product).map(([k, t]) => `<span class="badge badge-${k}">${t}</span>`).join("");

        card.innerHTML = `
            <div class="product-image-container">
                ${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(product.name)}" class="product-img" loading="lazy" decoding="async">` : ""}
                ${imgs[1] ? `<img src="${esc(imgs[1])}" alt="" class="product-img alt" loading="lazy" decoding="async">` : ""}
                <div class="product-badges">${badges}</div>
                <button class="product-fav-btn ${isFav ? "active" : ""}" aria-label="Añadir a favoritos">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                </button>
            </div>
            <div class="product-info">
                <div class="product-category">${esc(product.category)}</div>
                <h3 class="product-title">${esc(product.name)}</h3>
                <p class="product-desc-short">${esc(product.desc)}</p>
                ${sizes[0].ml ? `<div class="ml-chips" role="group" aria-label="Presentación en ml">${sizes.map((s, i) => `<button type="button" class="ml-chip${i ? "" : " active"}" data-i="${i}" aria-pressed="${!i}">${s.ml} ml</button>`).join("")}</div>` : ""}
                <div class="product-bottom-row">
                    <span class="product-price">${money(sizes[0].price)}</span>
                    <button class="add-cart-btn-round" aria-label="Añadir al carrito" ${out ? "disabled" : ""}>
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    </button>
                </div>
                <button type="button" class="details-btn">Ver detalles</button>
            </div>`;

        const price = card.querySelector(".product-price");
        card.querySelectorAll(".ml-chip").forEach(chip => chip.addEventListener("click", (e) => {
            e.stopPropagation();
            sel = Number(chip.dataset.i);
            card.querySelectorAll(".ml-chip").forEach(c => { c.classList.toggle("active", c === chip); c.setAttribute("aria-pressed", c === chip); });
            price.textContent = money(sizes[sel].price);
            price.classList.remove("tick"); void price.offsetWidth; price.classList.add("tick");
        }));

        card.querySelector(".product-fav-btn").addEventListener("click", async (e) => {
            e.stopPropagation();
            await this.toggleFavorite(product.id, e.currentTarget);
        });
        card.querySelector(".add-cart-btn-round").addEventListener("click", (e) => {
            e.stopPropagation();
            this.addToCart(product, sizes[sel]);
        });
        const open = () => this.openProductModal(product, sel);
        card.querySelector(".details-btn").addEventListener("click", open);
        card.querySelector(".product-image-container").addEventListener("click", open);
        return card;
    }

    /* ==========================================================================
       MODAL "VER DETALLES": galería (hasta 3 fotos), ml con precio dinámico y ficha
       ========================================================================== */
    setupProductModal() {
        const m = document.getElementById("product-modal");
        document.getElementById("pd-close").addEventListener("click", () => this.closeProductModal());
        m.addEventListener("click", (e) => { if (e.target === m) this.closeProductModal(); });
        m.querySelector(".pd-prev").addEventListener("click", () => this.pdGo(-1));
        m.querySelector(".pd-next").addEventListener("click", () => this.pdGo(1));
        document.addEventListener("keydown", (e) => {
            if (!m.classList.contains("active")) return;
            if (e.key === "ArrowLeft") this.pdGo(-1);
            if (e.key === "ArrowRight") this.pdGo(1);
        });
    }

    openProductModal(product, sizeIdx = 0) {
        this.pd = { product, imgs: productImages(product), i: 0, size: sizeIdx, qty: 1 };
        this._pdFocus = document.activeElement;
        this.renderPdGallery();
        this.renderProductModal();
        document.getElementById("product-modal").classList.add("active");
        document.body.style.overflow = "hidden";
        document.getElementById("pd-close").focus();
    }

    closeProductModal() {
        const m = document.getElementById("product-modal");
        if (!m || !m.classList.contains("active")) return;
        m.classList.remove("active");
        document.body.style.overflow = "";
        this._pdFocus?.focus?.();
    }

    pdGo(d) {
        const n = this.pd.imgs.length;
        if (n < 2) return;
        this.pd.i = (this.pd.i + d + n) % n;
        this.renderPdGallery();
    }

    renderPdGallery() {
        const { imgs, i, product } = this.pd;
        const img = document.getElementById("pd-img");
        img.src = imgs[i] || "";
        img.alt = `${product.name} – foto ${i + 1} de ${imgs.length}`;
        document.querySelectorAll(".pd-nav").forEach(b => b.classList.toggle("hidden", imgs.length < 2));
        const th = document.getElementById("pd-thumbs");
        th.classList.toggle("hidden", imgs.length < 2);
        th.replaceChildren(...imgs.map((src, n) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "pd-thumb" + (n === i ? " active" : "");
            b.setAttribute("aria-label", `Ver foto ${n + 1}`);
            b.innerHTML = `<img src="${esc(src)}" alt="">`;
            b.addEventListener("click", () => { this.pd.i = n; this.renderPdGallery(); });
            return b;
        }));
    }

    renderProductModal() {
        const { product: p, size, qty } = this.pd, sizes = productSizes(p), s = sizes[size], stock = stockOf(p);
        const avail = stock <= 0 ? ["sold", "Agotado"] : stock <= 5 ? ["low", `Últimas ${stock} unidades`] : ["ok", "Disponible"];
        const info = document.getElementById("pd-info");
        info.innerHTML = `
            <div class="product-category">${esc(p.category)}</div>
            <h2 id="pd-title">${esc(p.name)}</h2>
            <span class="avail avail-${avail[0]}">${avail[1]}</span>
            <div class="pd-price">${money(s.price)}</div>
            ${s.ml ? `<div class="pd-label">Presentación</div><div class="ml-chips">${sizes.map((z, n) => `<button type="button" class="ml-chip${n === size ? " active" : ""}" data-i="${n}">${z.ml} ml</button>`).join("")}</div>` : ""}
            <div class="pd-buy">
                <div class="quantity-controls">
                    <button type="button" class="quantity-btn" data-q="-1" aria-label="Menos">-</button>
                    <span class="quantity-val">${qty}</span>
                    <button type="button" class="quantity-btn" data-q="1" aria-label="Más">+</button>
                </div>
                <button type="button" class="btn btn-black" id="pd-add" ${stock <= 0 ? "disabled" : ""}>Agregar al carrito</button>
            </div>
            <div class="pd-label">Descripción</div>
            <p class="pd-desc">${esc(p.desc)}</p>
            <dl class="pd-facts">
                <div><dt>Categoría</dt><dd>${esc(p.category)}</dd></div>
                ${s.ml ? `<div><dt>Presentación</dt><dd>${s.ml} ml</dd></div>` : ""}
                <div><dt>Disponibilidad</dt><dd>${avail[1]}</dd></div>
            </dl>`;
        info.querySelectorAll(".ml-chip").forEach(c => c.addEventListener("click", () => { this.pd.size = Number(c.dataset.i); this.renderProductModal(); }));
        info.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => {
            this.pd.qty = Math.max(1, Math.min(stock === Infinity ? 99 : stock, qty + Number(b.dataset.q)));
            this.renderProductModal();
        }));
        info.querySelector("#pd-add").addEventListener("click", () => { this.addToCart(p, s, qty); this.closeProductModal(); });
    }

    /* ==========================================================================
       CHECKOUT: formulario "Completa tus datos" + envío Lima / Shalom
       ========================================================================== */
    setupCheckoutForm() {
        const form = document.getElementById("checkout-form");
        form.querySelector(".form-grid").innerHTML = CHECKOUT_FIELDS.map(f => `
            <div class="form-group${f.full ? " full-width" : ""}${f.shalomOnly ? " hidden" : ""}" data-field="${f.id}">
                <label for="co-${f.id}">${f.label}</label>
                <input class="form-control" id="co-${f.id}" type="${f.type || "text"}" ${f.digits ? 'inputmode="numeric"' : ""} ${f.max ? `maxlength="${f.max}"` : ""} autocomplete="${f.ac || "off"}" aria-describedby="co-${f.id}-err">
                <small class="field-hint bad" id="co-${f.id}-err" aria-live="polite"></small>
            </div>`).join("");

        form.addEventListener("input", (e) => {
            const f = CHECKOUT_FIELDS.find(x => `co-${x.id}` === e.target.id);
            if (!f) return;
            if (f.digits) e.target.value = e.target.value.replace(/\D/g, "");
            this.setFieldError(f.id, "");
        });
        form.querySelectorAll("[name=ship-type]").forEach(r => r.addEventListener("change", () => this.updateCheckoutShipping()));
        form.addEventListener("submit", (e) => { e.preventDefault(); this.submitCheckout(); });
    }

    shipType() { return document.querySelector("[name=ship-type]:checked").value; }

    getCheckoutTotals() {
        const subtotal = this.cart.reduce((acc, i) => acc + i.price * i.quantity, 0);
        const shalom = this.shipType() === "shalom";
        const shipping = shalom ? null : SHIPPING_LIMA; // null = por confirmar (Shalom)
        return { subtotal, shipping, shalom, total: subtotal + (shipping || 0) };
    }

    updateCheckoutShipping() {
        const t = this.getCheckoutTotals();
        document.querySelector("[data-field=shalom]").classList.toggle("hidden", !t.shalom);
        const prov = document.getElementById("co-province");
        if (!t.shalom) { prov.value = "Lima"; prov.readOnly = true; this.setFieldError("province", ""); }
        else { if (prov.readOnly) prov.value = ""; prov.readOnly = false; }
        document.getElementById("co-subtotal").textContent = money(t.subtotal);
        document.getElementById("co-shipping").textContent = t.shalom ? "Por Shalom · pago en agencia / por confirmar" : money(t.shipping);
        document.getElementById("co-total").textContent = money(t.total) + (t.shalom ? " + envío" : "");
    }

    setFieldError(id, msg) {
        const el = document.getElementById(`co-${id}-err`);
        if (el) el.textContent = msg;
        document.getElementById(`co-${id}`)?.setAttribute("aria-invalid", msg ? "true" : "false");
    }

    openCheckout() {
        if (this.cart.length === 0) return this.showToast("Tu carrito está vacío. Agrega productos primero.");
        this.updateCheckoutShipping();
        document.getElementById("payment-modal").classList.add("active");
    }

    async submitCheckout() {
        if (!this.cart.length) return;
        const shalom = this.shipType() === "shalom", v = {};
        let firstBad = null;
        CHECKOUT_FIELDS.forEach(f => {
            const el = document.getElementById(`co-${f.id}`);
            v[f.id] = el.value.trim().replace(/\s+/g, " ");
            if (f.shalomOnly && !shalom) { v[f.id] = ""; this.setFieldError(f.id, ""); return; }
            const ok = f.test.test(v[f.id]);
            this.setFieldError(f.id, ok ? "" : f.msg);
            if (!ok && !firstBad) firstBad = el;
        });
        if (firstBad) return firstBad.focus();

        const btn = document.getElementById("confirm-whatsapp-btn");
        btn.disabled = true;
        try {
            await this.processCheckout(v);
            document.getElementById("payment-modal").classList.remove("active");
            document.getElementById("checkout-form").reset();
        } finally {
            btn.disabled = false;
        }
    }

    async processCheckout(c) {
        if (this.cart.length === 0) return;
        try {
            const t = this.getCheckoutTotals();
            const shipping = {
                method: t.shalom ? "shalom" : "lima",
                label: t.shalom ? "Envío por agencia Shalom" : "Envío a Lima",
                cost: t.shipping,
                agency: t.shalom ? c.shalom : null
            };
            const customer = { name: c.name, lastName: c.lastName, phone: c.phone, dni: c.dni, province: c.province, district: c.district, address: c.address };
            const orderId = await createOrderInDb(this.currentUser ? this.currentUser.uid : null, this.cart, t.total,
                { customer, shipping, subtotal: t.subtotal, shippingCost: t.shipping });

            let msg = `Hola ${STORE.name}.\nQuiero realizar la compra de los siguientes productos:\n`;
            this.cart.forEach(i => { msg += `• ${i.quantity}x ${i.name}${i.ml ? ` (${i.ml} ml)` : ""} — ${money(i.price * i.quantity)}\n`; });
            msg += `\nSubtotal: ${money(t.subtotal)}`;
            msg += t.shalom ? `\nEnvío: Por Shalom — pago en agencia / por confirmar` : `\nEnvío a Lima: ${money(t.shipping)}`;
            msg += `\nTotal: ${money(t.total)}${t.shalom ? " + envío Shalom" : ""}`;
            msg += `\n\n*Datos del cliente*\nNombre: ${c.name} ${c.lastName}\nDNI: ${c.dni}\nCelular: ${c.phone}\nProvincia: ${c.province}\nDistrito: ${c.district}\nDirección: ${c.address}`;
            if (t.shalom) msg += `\nAgencia Shalom: ${c.shalom}`;
            msg += `\n\nMuchisimas gracias.\nRef-Orden: ${STORE.orderPrefix}-${orderId.substring(0, 6).toUpperCase()}`;

            this.cart = [];
            this.updateCartUI();
            window.open(`https://api.whatsapp.com/send?phone=${STORE.whatsapp}&text=${encodeURIComponent(msg)}`, "_blank");
            this.showToast("Pedido registrado. Redireccionando a WhatsApp...");
        } catch (err) {
            this.showToast(`Error al procesar el pedido: ${err.message}`);
            throw err;
        }
    }

    clearFilters() {
        this.filters.category = null;
        this.filters.maxPrice = this.priceCeiling;
        this.filters.sortBy = "newest";
        this.filters.searchQuery = "";
        
        document.getElementById("price-range").value = this.priceCeiling;
        document.getElementById("price-range-val").innerText = `S/ ${this.priceCeiling}`;
        document.getElementById("sort-select").value = "newest";
        document.getElementById("global-search-input").value = "";
        
        this.renderFiltersSidebar();
        this.renderCatalog();
    }

    filterNewArrivals() {
        this.clearFilters();
        this.filters.sortBy = "newest";
        window.location.hash = "#catalog";
        this.renderCatalog();
    }

    // (Se conserva del código original; ya no se usa porque las categorías ahora son dinámicas)
    getCategoryEmoji(cat) {
        const map = {
            "camiseros OG": "👚", 
            "polos calidad OG": "👕", 
            "camisas calidad OG": "👚", 
            "sueteres": "🧥", 
            "poleras": "🧥🧣", 
            "polos camiseros": "👕", 
            "pantalones": "👖",
            "camisas": "👚",
            "gorras": "🧢",
        };
        return map[cat] || "🏷️";
    }

    /* ==========================================================================
       GESTIÓN DEL CARRITO COMPLETO
       ========================================================================== */
    addToCart(product, size = productSizes(product)[0], qty = 1) {
        const key = `${product.id}__${size.ml || 0}`;
        const inCart = this.cart.filter(i => i.id === product.id).reduce((acc, i) => acc + i.quantity, 0);
        if (inCart + qty > stockOf(product)) return this.showToast("No hay más unidades disponibles de este perfume.");
        const existing = this.cart.find(i => (i.key || i.id) === key);
        if (existing) existing.quantity += qty;
        else this.cart.push({ key, id: product.id, name: product.name, category: product.category, desc: product.desc, imgUrl: productImages(product)[0] || "", ml: size.ml || null, price: size.price, quantity: qty });
        this.updateCartUI();
        const badge = document.getElementById("cart-badge");
        badge.classList.remove("bump");
        void badge.offsetWidth;
        badge.classList.add("bump");
        this.showToast(`¡Añadido! ${product.name}${size.ml ? ` · ${size.ml} ml` : ""}`);
    }

    updateCartUI() {
        writeLS(LS.cart, this.cart);
        const badge = document.getElementById("cart-badge");
        const list = document.getElementById("cart-items-list");
        const summaryPanel = document.getElementById("cart-summary-panel");
        const emptyState = document.getElementById("cart-empty-state");

        const totalItems = this.cart.reduce((acc, curr) => acc + curr.quantity, 0);
        
        if (totalItems > 0) {
            badge.innerText = totalItems;
            badge.classList.remove("hidden");
            emptyState.classList.add("hidden");
            list.classList.remove("hidden");
            summaryPanel.classList.remove("hidden");
            
            // Renderizar filas
            const frag = document.createDocumentFragment();
            let subtotal = 0;

            this.cart.forEach(item => {
                const row = document.createElement("div");
                row.className = "cart-item-row";
                row.innerHTML = `
                    <img src="${esc(item.imgUrl)}" alt="${esc(item.name)}" class="cart-item-img" width="96" height="96" loading="lazy" decoding="async">
                    <div class="cart-item-info">
                        <h4>${esc(item.name)}</h4>
                        <div class="cart-item-category">${esc(item.category)}${item.ml ? ` · <span class="cart-ml">${esc(item.ml)} ml</span>` : ""}</div>
                        <div class="quantity-controls">
                            <button class="quantity-btn dec-btn" aria-label="Quitar una unidad">-</button>
                            <span class="quantity-val">${item.quantity}</span>
                            <button class="quantity-btn inc-btn" aria-label="Agregar una unidad">+</button>
                        </div>
                    </div>
                    <div class="cart-item-actions">
                        <span class="cart-item-price">${money(item.price * item.quantity)}</span>
                        <button class="cart-item-delete-btn" aria-label="Eliminar">
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                        </button>
                    </div>
                `;

                // Eventos
                row.querySelector(".dec-btn").addEventListener("click", () => this.updateQuantity(item.key || item.id, -1));
                row.querySelector(".inc-btn").addEventListener("click", () => this.updateQuantity(item.key || item.id, 1));
                row.querySelector(".cart-item-delete-btn").addEventListener("click", () => this.removeFromCart(item.key || item.id));

                frag.appendChild(row);
                subtotal += item.price * item.quantity;
            });
            list.replaceChildren(frag);

            document.getElementById("cart-subtotal").innerText = money(subtotal);
            document.getElementById("cart-total").innerText = money(subtotal);

        } else {
            badge.classList.add("hidden");
            list.classList.add("hidden");
            summaryPanel.classList.add("hidden");
            emptyState.classList.remove("hidden");
        }
    }

    updateQuantity(key, change) {
        const item = this.cart.find(i => (i.key || i.id) === key);
        if (!item) return;
        const prod = this.products.find(p => p.id === item.id);
        const inCart = this.cart.filter(i => i.id === item.id).reduce((acc, i) => acc + i.quantity, 0);
        if (change > 0 && prod && inCart + change > stockOf(prod)) return this.showToast("No hay más unidades disponibles.");
        item.quantity += change;
        if (item.quantity <= 0) this.removeFromCart(key); else this.updateCartUI();
    }

    removeFromCart(key) {
        this.cart = this.cart.filter(i => (i.key || i.id) !== key);
        this.updateCartUI();
    }

    clearCart() {
        this.cart = [];
        this.updateCartUI();
        this.showToast("Carrito vaciado correctamente");
    }


    /* ==========================================================================
       GESTIÓN DE FAVORITOS
       ========================================================================== */
    async toggleFavorite(productId, buttonElement) {
        if (!this.currentUser) {
            this.showToast("Por favor, inicia sesión para guardar favoritos.");
            window.location.hash = "#profile";
            return;
        }

        try {
            const added = await toggleFavoriteInDb(this.currentUser.uid, productId);
            if (added) {
                this.favorites.push(productId);
                buttonElement.classList.add("active");
                this.showToast("Guardado en favoritos");
            } else {
                this.favorites = this.favorites.filter(id => id !== productId);
                buttonElement.classList.remove("active");
                this.showToast("Eliminado de tus favoritos");
            }
            this.renderFavorites();
        } catch (err) {
            this.showToast("No se pudo completar la acción de favoritos.");
        }
    }

    renderFavorites() {
        const grid = document.getElementById("favorites-grid");
        const emptyState = document.getElementById("favs-empty-state");

        const favProducts = this.products.filter(p => this.favorites.includes(p.id));

        if (favProducts.length === 0) {
            grid.replaceChildren();
            emptyState.classList.remove("hidden");
            grid.classList.add("hidden");
        } else {
            emptyState.classList.add("hidden");
            grid.classList.remove("hidden");
            const frag = document.createDocumentFragment();
            favProducts.forEach((p, i) => frag.appendChild(this.buildProductCard(p, i)));
            grid.replaceChildren(frag);
        }
        this.observeReveals(grid);
    }

    /* ==========================================================================
       SECCIÓN: CUENTA / PERFIL
       ========================================================================== */
    updateAuthUI(isAuthenticated, profile) {
        const authContainer = document.getElementById("auth-container");
        const dashboard = document.getElementById("profile-dashboard");
        const navProfile = document.getElementById("nav-profile-link");
        const navAdmin = document.getElementById("nav-admin");

        if (isAuthenticated) {
            authContainer.classList.add("hidden");
            dashboard.classList.remove("hidden");
            navProfile.innerText = "Mi Perfil";
            
            if (this.isAdmin) {
                navAdmin.classList.remove("hidden");
            } else {
                navAdmin.classList.add("hidden");
            }
        } else {
            authContainer.classList.remove("hidden");
            dashboard.classList.add("hidden");
            navProfile.innerText = "Cuenta";
            navAdmin.classList.add("hidden");
            
            document.getElementById("login-card").classList.remove("hidden");
            document.getElementById("register-card").classList.add("hidden");
        }
    }

    async loadProfileView() {
        if (!this.currentUser) return;

        // Cargar campos del usuario
        document.getElementById("user-display-name").innerText = this.currentUser.displayName || "Usuario Perfumes Luis";
        document.getElementById("user-display-email").innerText = this.currentUser.email;
        document.getElementById("user-profile-img").src = this.currentUser.photoURL || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?q=80&w=250&auto=format&fit=crop";
        document.getElementById("user-role-badge").innerText = this.isAdmin ? "Administrador Jefe" : "Cliente Premium";

        // Autocompletar form de edición
        document.getElementById("edit-name").value = this.currentUser.displayName || "";
        document.getElementById("edit-photo-url").value = this.currentUser.photoURL || "";

        // Consultar registro fecha en Firestore
        try {
            const profile = await getUserProfile(this.currentUser.uid);
            if (profile && profile.createdAt) {
                const date = new Date(profile.createdAt).toLocaleDateString();
                document.getElementById("user-register-date").innerText = `Miembro desde el: ${date}`;
            }
        } catch (e) { console.warn(e.message); }

        // Cargar pedidos de este usuario
        const ordersList = document.getElementById("orders-list-container");
        ordersList.innerHTML = "<p>Buscando órdenes en el sistema...</p>";

        try {
            const orders = await getUserOrdersFromDb(this.currentUser.uid);
            ordersList.innerHTML = "";
            if (orders.length === 0) {
                ordersList.innerHTML = "<p>No has realizado ningún pedido todavía.</p>";
            } else {
                orders.forEach(order => {
                    const oCard = document.createElement("div");
                    oCard.className = "order-card";
                    oCard.innerHTML = `
                        <div class="order-header">
                            <div>
                                <div class="order-id">ORDEN: ${STORE.orderPrefix}-${esc(order.id.substring(0,8).toUpperCase())}</div>
                                <div class="order-date">${esc(new Date(order.createdAt).toLocaleString())}</div>
                            </div>
                            <span class="order-status status-${esc(order.status)}">${esc(order.status)}</span>
                        </div>
                        <div class="order-items-summary">
                            ${order.items.map(i => `${esc(i.quantity)}x ${esc(i.name)}${i.ml ? ` · ${esc(i.ml)} ml` : ""}`).join("<br>")}
                        </div>
                        <div style="text-align: right; font-weight: 600; margin-top: 15px;">
                            Total: ${money(order.total)}
                        </div>
                    `;
                    ordersList.appendChild(oCard);
                });
            }
        } catch (err) {
            ordersList.innerHTML = "<p>Error al sincronizar con el servidor de pedidos.</p>";
        }
    }

    /* ==========================================================================
       PANEL CONTROL DEL ADMINISTRADOR (CRUD COMPLETO & DASHBOARD)
       ========================================================================== */
    async loadAdminView() {
        if (!this.isAdmin) return;

        // Primero lo que no depende de la red (categorías, posts y almacén con los datos ya cargados)
        this.populateCategorySelect();
        this.renderAdminCategories();
        this.renderAdminPosts();
        this.renderWarehouse();

        try {
            // Obtener Estadísticas de Firebase
            const stats = await getSystemStats();
            document.getElementById("stat-total-users").innerText = stats.usersCount;
            document.getElementById("stat-total-products").innerText = stats.productsCount;
            document.getElementById("stat-total-orders").innerText = stats.ordersCount;

            // Renderizar Pedidos Recibidos
            const ordersAdminBody = document.getElementById("admin-orders-table-body");
            ordersAdminBody.innerHTML = "";

            const allOrders = await getAllOrdersAdmin();
            allOrders.forEach(order => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><strong>${STORE.orderPrefix}-${esc(order.id.substring(0,8).toUpperCase())}</strong></td>
                    <td>${order.customer ? `<strong>${esc(order.customer.name)} ${esc(order.customer.lastName)}</strong><br><small>Cel. ${esc(order.customer.phone)} · DNI ${esc(order.customer.dni)}<br>${esc(order.customer.district)}, ${esc(order.customer.province)}<br>${esc(order.customer.address)}</small><br><small><strong>${esc(order.shipping?.label || "")}</strong>${order.shipping?.agency ? ` · ${esc(order.shipping.agency)}` : ""}</small>` : `${esc(order.userId)}<br><small>${esc(new Date(order.createdAt).toLocaleDateString())}</small>`}</td>
                    <td>${esc(new Date(order.createdAt).toLocaleDateString())}</td>
                    <td>${order.items.map(i => `${esc(i.quantity)}x ${esc(i.name)}${i.ml ? ` · ${esc(i.ml)} ml` : ""}`).join("<br>")}</td>
                    <td>
                        <select class="form-control status-select" style="padding: 6px; width: 130px;">
                            <option value="pendiente" ${order.status === 'pendiente' ? 'selected' : ''}>Pendiente</option>
                            <option value="shipped" ${order.status === 'shipped' ? 'selected' : ''}>Enviado</option>
                            <option value="completed" ${order.status === 'completed' ? 'selected' : ''}>Completado</option>
                        </select>
                    </td>
                    <td>
                        <button class="btn btn-black btn-sm update-order-status-btn">Actualizar</button>
                    </td>
                `;

                tr.querySelector(".update-order-status-btn").addEventListener("click", async () => {
                    const newStatus = tr.querySelector(".status-select").value;
                    try {
                        await updateOrderStatus(order.id, newStatus);
                        this.showToast("Estado del pedido actualizado");
                        this.loadAdminView();
                    } catch (err) {
                        this.showToast("Error al guardar estado de envío");
                    }
                });

                ordersAdminBody.appendChild(tr);
            });

            // Dibujar Gráfico en Canvas de forma nativa
            this.drawAdminChart(allOrders);

        } catch (err) {
            this.showToast("Error al consultar la sección administrativa de base de datos.");
        }
    }

    renderWarehouse() {
        const warehouseBody = document.getElementById("warehouse-table-body");
        const frag = document.createDocumentFragment();

        this.products.forEach(p => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><img src="${esc(productImages(p)[0] || "")}" alt="${esc(p.name)}" width="56" height="56" loading="lazy" decoding="async"></td>
                <td><strong>${esc(p.name)}</strong></td>
                <td>${esc(p.category)}</td>
                <td>${priceRange(p)}</td>
                <td><span class="stock-indicator ${p.stock < 10 ? 'low-stock' : ''}">${esc(p.stock)} unidades</span></td>
                <td>
                    <button class="btn btn-outline btn-sm edit-btn-table">Editar</button>
                    <button class="btn btn-danger btn-sm delete-btn-table">Eliminar</button>
                </td>
            `;

            // Control CRUD
            tr.querySelector(".edit-btn-table").addEventListener("click", () => this.startEditProduct(p));
            tr.querySelector(".delete-btn-table").addEventListener("click", () => this.deleteProduct(p.id));

            frag.appendChild(tr);
        });
        warehouseBody.replaceChildren(frag);
    }

    /* ---- Formulario de producto: hasta 3 fotos + presentaciones (ml → precio) ---- */
    setupProductForm() {
        this.pImgs = ["", "", ""];
        this.renderImgSlots();
        this.renderSizeRows([{}, {}, {}]);
        document.getElementById("add-size-btn").addEventListener("click", () => document.getElementById("size-rows").appendChild(this.sizeRowEl()));
        document.getElementById("product-form").addEventListener("submit", (e) => { e.preventDefault(); this.saveProduct(); });
        document.getElementById("cancel-edit-btn").addEventListener("click", () => this.resetProductForm());
    }

    renderImgSlots() {
        document.getElementById("img-slots").replaceChildren(...this.pImgs.map((src, i) => {
            const slot = document.createElement("div");
            slot.className = "img-slot";
            slot.innerHTML = `
                <div class="img-slot-prev">${src ? `<img src="${esc(src)}" alt="Foto ${i + 1}">` : `<span>Foto ${i + 1}${i ? "" : " *"}</span>`}</div>
                <label class="btn btn-outline btn-sm">${src ? "Cambiar" : "Elegir"}<input type="file" accept="image/*" hidden></label>
                ${src ? '<button type="button" class="btn btn-sm img-slot-del">Quitar</button>' : ""}`;
            slot.querySelector("input").addEventListener("change", async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try { this.pImgs[i] = await fileToCoverDataUrl(file, 800, 800, 0.72); this.renderImgSlots(); }
                catch (err) { this.showToast(err.message); }
            });
            slot.querySelector(".img-slot-del")?.addEventListener("click", () => { this.pImgs[i] = ""; this.renderImgSlots(); });
            return slot;
        }));
    }

    sizeRowEl(r = {}) {
        const row = document.createElement("div");
        row.className = "size-row";
        row.innerHTML = `
            <input type="number" class="form-control s-ml" min="1" step="1" placeholder="ml (ej. 50)" value="${esc(r.ml ?? "")}" aria-label="Mililitros">
            <input type="number" class="form-control s-price" min="0.01" step="0.01" placeholder="Precio S/" value="${esc(r.price ?? "")}" aria-label="Precio en soles">
            <button type="button" class="btn btn-outline btn-sm" aria-label="Quitar presentación">✕</button>`;
        row.querySelector("button").addEventListener("click", () => row.remove());
        return row;
    }

    renderSizeRows(rows) {
        document.getElementById("size-rows").replaceChildren(...rows.map(r => this.sizeRowEl(r)));
    }

    readSizes() {
        const sizes = [];
        for (const row of document.querySelectorAll("#size-rows .size-row")) {
            const mlRaw = row.querySelector(".s-ml").value.trim(), prRaw = row.querySelector(".s-price").value.trim();
            if (!mlRaw && !prRaw) continue;
            const ml = parseInt(mlRaw, 10), price = parseFloat(prRaw);
            if (!(ml > 0) || !(price > 0)) return { error: "Cada presentación necesita ml y precio mayores a 0." };
            sizes.push({ ml, price: Math.round(price * 100) / 100 });
        }
        if (!sizes.length) return { error: "Agrega al menos una presentación con sus ml y precio." };
        sizes.sort((x, y) => x.ml - y.ml);
        for (let i = 1; i < sizes.length; i++) {
            if (sizes[i].ml === sizes[i - 1].ml) return { error: `La presentación de ${sizes[i].ml} ml está repetida.` };
            if (sizes[i].price <= sizes[i - 1].price) return { error: `${sizes[i].ml} ml debe costar más que ${sizes[i - 1].ml} ml.` };
        }
        return { sizes };
    }

    async saveProduct() {
        const id = document.getElementById("form-product-id").value;
        const images = this.pImgs.filter(Boolean);
        if (!images.length) return this.showToast("Sube al menos una foto del producto.");
        const { sizes, error } = this.readSizes();
        if (error) return this.showToast(error);

        const data = {
            name: document.getElementById("product-name").value.trim(),
            category: document.getElementById("product-category").value,
            stock: parseInt(document.getElementById("product-stock").value, 10) || 0,
            desc: document.getElementById("product-desc").value.trim(),
            images,
            imgUrl: images[0],          // se conserva para compatibilidad (tarjetas, carrito, categorías)
            sizes,
            price: sizes[0].price       // precio "desde": lo usan el filtro y el orden del catálogo
        };
        if (JSON.stringify(data).length > 950000) return this.showToast("Las fotos pesan demasiado. Usa imágenes más livianas.");

        try {
            if (id) { await updateProductData(id, data); this.showToast("Producto actualizado en el almacén"); }
            else { await createProduct(data); this.showToast("Producto publicado correctamente"); }
            this.resetProductForm();
            await this.loadProducts();
            this.renderCatalog();
            this.renderHome();
            this.loadAdminView();
            document.querySelector("[data-admin-tab='warehouse']").click();
        } catch (err) {
            this.showToast(`Error: ${err.message}`);
        }
    }

    startEditProduct(product) {
        document.getElementById("form-product-id").value = product.id;
        document.getElementById("product-name").value = product.name;
        this.populateCategorySelect(product.category);
        document.getElementById("product-stock").value = product.stock;
        document.getElementById("product-desc").value = product.desc;
        const imgs = productImages(product);
        this.pImgs = [imgs[0] || "", imgs[1] || "", imgs[2] || ""];
        this.renderImgSlots();
        // Producto antiguo (sin ml): se muestra su precio y solo falta indicar los ml
        this.renderSizeRows(Array.isArray(product.sizes) && product.sizes.length ? productSizes(product) : [{ price: product.price }]);

        document.getElementById("form-product-title").innerText = "Modificar producto registrado";
        document.getElementById("submit-product-btn").innerText = "Guardar cambios en producto";
        document.getElementById("cancel-edit-btn").style.display = "inline-flex";
        document.querySelector("[data-admin-tab='add-product']").click();
    }

    resetProductForm() {
        document.getElementById("product-form").reset();
        document.getElementById("form-product-id").value = "";
        this.pImgs = ["", "", ""];
        this.renderImgSlots();
        this.renderSizeRows([{}, {}, {}]);
        document.getElementById("form-product-title").innerText = "Nuevo producto";
        document.getElementById("submit-product-btn").innerText = "Publicar producto";
        document.getElementById("cancel-edit-btn").style.display = "none";
        this.populateCategorySelect();
    }

    async deleteProduct(productId) {
        if (confirm("¿Estás completamente seguro de que deseas eliminar este producto de forma permanente?")) {
            try {
                await deleteProductFromDb(productId);
                this.showToast("Producto eliminado de la base de datos");
                await this.loadProducts();
                this.renderCatalog();
                this.renderHome();
                this.loadAdminView();
            } catch (err) {
                this.showToast("Error al intentar procesar la eliminación");
            }
        }
    }

    drawAdminChart(orders) {
        const canvas = document.getElementById("admin-stats-chart");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Datos de ejemplo por meses; el último punto muestra el total real de pedidos
        const monthlyData = [12, 19, 3, 5, 2, 3, orders.length];
        const labels = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul"];
        
        const padding = 30;
        const chartWidth = canvas.width - (padding * 2);
        const chartHeight = canvas.height - (padding * 2);
        const maxVal = Math.max(...monthlyData, 10);
        
        // Dibujar Fondo e Interfaz del Gráfico
        ctx.strokeStyle = "#E7DFD3";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padding, padding);
        ctx.lineTo(padding, canvas.height - padding);
        ctx.lineTo(canvas.width - padding, canvas.height - padding);
        ctx.stroke();

        // Trazar Curva
        ctx.strokeStyle = "#2B1620";
        ctx.lineWidth = 2.5;
        ctx.beginPath();

        const points = [];

        for (let i = 0; i < monthlyData.length; i++) {
            const x = padding + (i * (chartWidth / (monthlyData.length - 1)));
            const y = (canvas.height - padding) - ((monthlyData[i] / maxVal) * chartHeight);
            points.push({x, y});
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();

        // Dibujar Puntos de Anclaje y Textos
        ctx.font = "10px Jost, sans-serif";
        ctx.textAlign = "center";

        points.forEach((pt, idx) => {
            ctx.fillStyle = "#B08A4E";
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = "#6F665D";
            ctx.fillText(labels[idx], pt.x, canvas.height - 10);
            ctx.fillText(monthlyData[idx], pt.x, pt.y - 10);
        });
    }

    /* ==========================================================================
       NOTIFICACIONES FLOTANTES (TOAST SYSTEM)
       ========================================================================== */
    showToast(message) {
        const container = document.getElementById("toast-container");
        const toast = document.createElement("div");
        toast.className = "toast";
        toast.textContent = message;

        container.appendChild(toast);
        
        // Trigger de animación de entrada
        requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add("show")));

        // Destrucción tras ciclo completado
        setTimeout(() => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 400);
        }, 3000);
    }
}

// Instanciar Aplicación Core como módulo activo
export const app = new App();

// Los botones con onclick="app.filterNewArrivals()" del HTML necesitan acceso global
window.app = app;
