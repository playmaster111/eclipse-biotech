// Variables from data.js: WIKI_DATA, CATEGORIES

// --- Neural Canvas Background ---
const canvas = document.getElementById('particle-canvas');
let ctx = canvas ? canvas.getContext('2d') : null;

// --- Supabase Cloud Sync Configuration ---
// TO ENABLE CLOUD ACCOUNTS: Replace these placeholders with your Supabase credentials
const SUPABASE_URL = ''; 
const SUPABASE_KEY = ''; 
let sb = null;

if (SUPABASE_URL && SUPABASE_KEY) {
    try {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        console.log("ECLIPSE_DATABASE: CLOUD_SYNC_INITIALIZED");
    } catch (e) {
        console.error("ECLIPSE_DATABASE: CLOUD_SYNC_FAILED", e);
    }
} else {
    console.warn("ECLIPSE_DATABASE: LOCAL_ONLY_MODE (No credentials found)");
}

let width, height;
let particles = [];
let currentParticleMode = localStorage.getItem('eclipse_particle_mode') || 'neural';
let currentVelocityScale = parseFloat(localStorage.getItem('eclipse_velocity_scale') || '1');
const isMobileDevice = typeof window !== 'undefined' && window.innerWidth <= 768;
let CONNECTION_DISTANCE = isMobileDevice ? 90 : 125;
let CONNECTION_DIST_SQ = CONNECTION_DISTANCE * CONNECTION_DISTANCE;
let PARTICLE_COUNT = isMobileDevice ? 32 : 55;
let mouse = { x: null, y: null };

window.addEventListener('mousemove', (e) => { mouse.x = e.x; mouse.y = e.y; });
window.addEventListener('mouseout', () => { mouse.x = null; mouse.y = null; });

/* ═══════════════════════════════════════════════════════════════════════════
   CORE UTILITIES, SAFETY & BOOKMARK VAULT STATE
   ═══════════════════════════════════════════════════════════════════════════ */
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeJsonParse(raw, fallback) {
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
        return fallback;
    }
}

const ECLIPSE_CATEGORY_META = {
    anabolic:        { icon: 'dna',               color: '#00f0ff' },
    peptides:        { icon: 'syringe',           color: '#b5ff4d' },
    nootropic:       { icon: 'brain',             color: '#ff3a5c' },
    ancillaries:     { icon: 'capsules',          color: '#ffaa00' },
    cannabis:        { icon: 'leaf',              color: '#39e58c' },
    depressants:     { icon: 'moon',              color: '#bf00ff' },
    stimulants:      { icon: 'bolt',              color: '#ff6600' },
    sarms:           { icon: 'atom',              color: '#00d4ff' },
    prohormones:     { icon: 'vial',              color: '#ff7733' },
    'sex-hormones':  { icon: 'venus-mars',        color: '#ff55aa' },
    corticosteroids: { icon: 'shield-virus',      color: '#ffd166' },
    longevity:       { icon: 'hourglass-half',    color: '#2ceaa3' },
    antidepressants: { icon: 'smile-beam',        color: '#6ec6ff' },
    opioids:         { icon: 'pills',             color: '#ff4d6d' },
    psychedelics:    { icon: 'eye',               color: '#c77dff' },
    dissociatives:   { icon: 'cubes',             color: '#9d4edd' },
    entactogens:     { icon: 'heart',             color: '#ff6b9d' },
    inhalants:       { icon: 'wind',              color: '#80ed99' },
    nps:             { icon: 'flask',             color: '#f77f00' },
    recreational:    { icon: 'glass-martini-alt', color: '#ff9f1c' },
    reference:       { icon: 'book-medical',      color: '#90e0ef' }
};

function getCategoryMeta(catKey) {
    return ECLIPSE_CATEGORY_META[catKey] || { icon: 'flask', color: '#00f0ff' };
}

let bookmarkedCompounds = new Set(safeJsonParse(localStorage.getItem('eclipse_bookmarks'), []));

function saveBookmarks() {
    localStorage.setItem('eclipse_bookmarks', JSON.stringify(Array.from(bookmarkedCompounds)));
    updateVaultNavBadge();
}

function toggleBookmark(id, event) {
    if (event) {
        event.stopPropagation();
        event.preventDefault();
    }
    if (bookmarkedCompounds.has(id)) {
        bookmarkedCompounds.delete(id);
    } else {
        bookmarkedCompounds.add(id);
    }
    saveBookmarks();

    document.querySelectorAll(`.bookmark-btn[data-id="${id}"]`).forEach(btn => {
        const isBookmarked = bookmarkedCompounds.has(id);
        btn.className = `bookmark-btn ${isBookmarked ? 'active' : ''}`;
        btn.innerHTML = `<i class="${isBookmarked ? 'fas' : 'far'} fa-star"></i>`;
        btn.title = isBookmarked ? 'Remove from Vault Bookmarks' : 'Pin to Vault Bookmarks';
    });

    if (document.getElementById('pinned-substances-grid')) {
        renderPinnedSubstances();
    }
}

function getBookmarkStarHtml(id) {
    const isBookmarked = bookmarkedCompounds.has(id);
    return `<button class="bookmark-btn ${isBookmarked ? 'active' : ''}" data-id="${id}" onclick="toggleBookmark('${id}', event)" title="${isBookmarked ? 'Remove from Vault Bookmarks' : 'Pin to Vault Bookmarks'}">
        <i class="${isBookmarked ? 'fas' : 'far'} fa-star"></i>
    </button>`;
}

function updateVaultNavBadge() {
    const btn = document.getElementById('vault-nav-btn');
    if (btn) {
        const count = bookmarkedCompounds.size;
        btn.innerText = `> _RESEARCH_VAULT${count > 0 ? ` (${count})` : ''}`;
    }
}

window.onerror = function(msg, url, lineNo, columnNo, error) {
    console.error("ECLIPSE_CRITICAL_ERROR:", msg, "at", url, ":", lineNo);
    showNotify("SYSTEM_ERROR: " + msg, 10000);
    return false;
};

function resize() { 
    if (!canvas) return;
    width = canvas.width = window.innerWidth; 
    height = canvas.height = window.innerHeight; 
}
window.addEventListener('resize', resize); resize();

function getThemeParticleColor() {
    const theme = document.documentElement.getAttribute('data-theme') || 'cyberpunk';
    switch(theme) {
        case 'hacker':   return { r:0,   g:255, b:65  };
        case 'blood':    return { r:220, g:20,  b:60  };
        case 'clinical': return { r:0,   g:120, b:220 };
        default:         return { r:0,   g:240, b:255 };
    }
}

class Particle {
    constructor() { this.init(); }
    init() {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        // Varied sizes: mostly tiny, occasionally larger
        this.size = Math.random() < 0.15 ? Math.random() * 2.5 + 2 : Math.random() * 1.2 + 0.4;
        this.opacity = Math.random() * 0.4 + 0.3;
        this.opacityDir = Math.random() < 0.5 ? 1 : -1;
        this.opacitySpeed = Math.random() * 0.004 + 0.001;
        this.resetVelocity();
    }
    resetVelocity() {
        const baseSpeed = currentParticleMode === 'stars' ? 3 : 0.8;
        this.vx = (Math.random() - 0.5) * baseSpeed * currentVelocityScale;
        this.vy = (Math.random() - 0.5) * baseSpeed * currentVelocityScale;
        if (currentParticleMode === 'stars') {
            this.vx = (Math.random() * 2 + 1) * currentVelocityScale;
            this.vy = (Math.random() - 0.5) * 0.5 * currentVelocityScale;
        }
        if (currentParticleMode === 'snow') {
            this.vy = (Math.random() * 1 + 0.5) * currentVelocityScale;
            this.vx = (Math.random() - 0.5) * 0.5 * currentVelocityScale;
        }
    }
    update() {
        this.x += this.vx; this.y += this.vy;
        // Pulse opacity
        this.opacity += this.opacitySpeed * this.opacityDir;
        if (this.opacity > 0.75 || this.opacity < 0.1) this.opacityDir *= -1;

        if (currentParticleMode === 'neural') {
            if (this.x < 0 || this.x > width) this.vx *= -1;
            if (this.y < 0 || this.y > height) this.vy *= -1;
        } else {
            if (this.x > width) this.x = 0;
            if (this.x < 0) this.x = width;
            if (this.y > height) this.y = 0;
            if (this.y < 0) this.y = height;
        }
        if (mouse.x && mouse.y && currentParticleMode === 'neural') {
            let dx = mouse.x - this.x, dy = mouse.y - this.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 150) { this.x -= dx * 0.025; this.y -= dy * 0.025; }
        }
    }
    draw() {
        if (!ctx) return;
        const c = getThemeParticleColor();
        ctx.beginPath();
        if (currentParticleMode === 'stars') {
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(this.x - this.vx * 4, this.y - this.vy * 4);
            ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},0.7)`;
            ctx.lineWidth = this.size * 0.5;
            ctx.stroke();
        } else if (currentParticleMode === 'snow') {
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,255,255,${this.opacity})`;
            ctx.fill();
        } else {
            // neural mode — glow bloom on larger particles
            if (this.size > 2) {
                const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size * 4);
                grad.addColorStop(0, `rgba(${c.r},${c.g},${c.b},${this.opacity * 0.8})`);
                grad.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size * 4, 0, Math.PI * 2);
                ctx.fillStyle = grad;
                ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${this.opacity})`;
            ctx.fill();
        }
    }
}

function initParticles() {
    particles = [];
    const isMobile = window.innerWidth <= 768;
    const savedDensity = parseInt(localStorage.getItem('eclipse_particle_density') || '', 10);
    const densityInput = document.getElementById('particleDensity');
    if (densityInput && document.activeElement === densityInput) {
        PARTICLE_COUNT = Math.max(10, Math.min(150, parseInt(densityInput.value, 10) || 55));
        localStorage.setItem('eclipse_particle_density', String(PARTICLE_COUNT));
    } else if (!isNaN(savedDensity) && savedDensity >= 10) {
        PARTICLE_COUNT = savedDensity;
        if (densityInput) densityInput.value = savedDensity;
    } else {
        PARTICLE_COUNT = isMobile ? 32 : 55;
        if (densityInput) densityInput.value = PARTICLE_COUNT;
    }
    CONNECTION_DISTANCE = isMobile ? 90 : 125;
    CONNECTION_DIST_SQ = CONNECTION_DISTANCE * CONNECTION_DISTANCE;
    for (let i = 0; i < PARTICLE_COUNT; i++) particles.push(new Particle());
}

function animateParticles() {
    if (!ctx || currentParticleMode === 'none') {
        if (ctx) ctx.clearRect(0, 0, width, height);
        requestAnimationFrame(animateParticles);
        return;
    }
    ctx.clearRect(0, 0, width, height);
    const c = getThemeParticleColor();
    for (let i = 0; i < particles.length; i++) {
        particles[i].update(); particles[i].draw();
        if (currentParticleMode === 'neural') {
            for (let j = i + 1; j < particles.length; j++) {
                let dx = particles[i].x - particles[j].x, dy = particles[i].y - particles[j].y;
                let distSq = dx * dx + dy * dy;
                if (distSq < CONNECTION_DIST_SQ) {
                    let distance = Math.sqrt(distSq);
                    const alpha = 0.18 * (1 - distance / CONNECTION_DISTANCE);
                    ctx.beginPath();
                    ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},${alpha})`;
                    ctx.lineWidth = 0.6;
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(particles[j].x, particles[j].y);
                    ctx.stroke();
                }
            }
        }
    }
    requestAnimationFrame(animateParticles);
}
initParticles(); 
if (ctx) animateParticles();
// --------------------------------
// --- Custom Dialog System ---
function showNotify(message, durationOrType = 4000) {
    const container = document.getElementById('notification-container');
    if (!container) return;
    let duration = 4000;
    let iconClass = 'fa-info-circle';
    let iconColor = 'var(--accent)';

    if (typeof durationOrType === 'number') {
        duration = durationOrType;
    } else if (durationOrType === 'error') {
        duration = 6000;
        iconClass = 'fa-exclamation-triangle';
        iconColor = 'var(--red, #ff3a5c)';
    } else if (durationOrType === 'success') {
        iconClass = 'fa-check-circle';
        iconColor = '#00ffaa';
    } else if (durationOrType === 'warning') {
        iconClass = 'fa-exclamation-circle';
        iconColor = '#ffaa00';
    }

    const toast = document.createElement('div');
    toast.className = 'notification';
    toast.innerHTML = `<i class="fas ${iconClass}" style="margin-right: 10px; color: ${iconColor}"></i> <span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 400);
    }, duration);
}

function showConfirm(message, onConfirm) {
    const modal = document.getElementById('confirm-modal');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');
    
    if (!modal || !msgEl) return;
    
    msgEl.innerText = message;
    modal.style.display = 'flex';

    const close = () => { modal.style.display = 'none'; };
    okBtn.onclick = () => { close(); if (onConfirm) onConfirm(); };
    cancelBtn.onclick = close;
    modal.onclick = (e) => { if (e.target === modal) close(); };
}
// --------------------------------
// --- Ambient Audio Logic ---
// --------------------------------
// --- Ambient Audio Logic ---
const bgMusic = document.getElementById('bgMusic');
const introAudio = document.getElementById('introAudio');
const muteBtn = document.getElementById('muteBtn');
const volumeSlider = document.getElementById('volumeSlider');
const volumeIcon = document.getElementById('volumeIcon');

const SONG_LIBRARY = [
    { id: 'main', name: 'MAIN_THEME', artist: 'Eclipse Biotech', url: 'bg_music.mp3' },
    { id: 'track2', name: 'Something To Me', artist: 'Josh Baker', url: 'Josh Baker - Something To Me.mp3' },
    { id: 'track3', name: 'Torino', artist: 'Unknown', url: 'Torino.mp3' },
    { id: 'track4', name: 'Make U Whole', artist: 'Unknown', url: 'Make U Whole.mp3' }
];

let isAudioInitialized = false;
let currentTrackIndex = parseInt(localStorage.getItem('eclipse_track_index') || '0');

function updateAudioUI() {
    if (!volumeIcon || !muteBtn) return;
    const isMuted = bgMusic.paused || bgMusic.volume === 0;
    if (isMuted) {
        volumeIcon.className = 'fas fa-volume-mute';
        muteBtn.classList.add('muted');
        muteBtn.classList.remove('playing');
        if (volumeSlider) volumeSlider.classList.add('muted');
    } else {
        volumeIcon.className = 'fas fa-volume-up';
        muteBtn.classList.add('playing');
        muteBtn.classList.remove('muted');
        if (volumeSlider) volumeSlider.classList.remove('muted');
    }
}

function initAudio(skipPlay = false) {
    if (isAudioInitialized && !skipPlay) return;
    const savedVol = localStorage.getItem('eclipse_volume');
    const initialVol = savedVol !== null ? parseFloat(savedVol) : 0.6;
    if (!bgMusic.src || bgMusic.src.includes('undefined')) {
        bgMusic.src = SONG_LIBRARY[currentTrackIndex].url;
    }
    bgMusic.volume = initialVol;
    if (volumeSlider) volumeSlider.value = initialVol;
    if (skipPlay) { isAudioInitialized = true; return; }
    
    // Fallback logic for missing files
    bgMusic.onerror = () => {
        console.warn("ECLIPSE_AUDIO: Source error, falling back to main theme.");
        if (currentTrackIndex !== 0) {
            currentTrackIndex = 0;
            localStorage.setItem('eclipse_track_index', 0);
            bgMusic.src = SONG_LIBRARY[0].url;
            bgMusic.play().catch(e => {});
            if (typeof initTrackSelector === 'function') initTrackSelector();
            showNotify("AUDIO_RECOVERY: Default theme restored.", 3000);
        }
    };

    const playAttempt = bgMusic.play();
    if (playAttempt !== undefined) {
        playAttempt.then(() => {
            isAudioInitialized = true;
            updateAudioUI();
            document.removeEventListener('click', initAudio);
            document.removeEventListener('keydown', initAudio);
        }).catch(error => {
            if (error.name === 'NotAllowedError') {
                console.log("Autoplay blocked, waiting for interaction.");
            } else {
                console.error("Playback failed:", error);
            }
        });
    }
}

function toggleMusic() {
    if (bgMusic.paused) bgMusic.play();
    else bgMusic.pause();
    updateAudioUI();
}

if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isAudioInitialized) initAudio();
        else toggleMusic();
    });
}
if (volumeSlider) {
    volumeSlider.addEventListener('input', (e) => {
        const val = e.target.value;
        bgMusic.volume = val;
        localStorage.setItem('eclipse_volume', val);
        updateAudioUI();
    });
}
document.addEventListener('click', initAudio);
document.addEventListener('keydown', initAudio);

window.playClickSound = function() {
    try {
        const audio = document.getElementById('clickSound');
        if (audio) {
            audio.currentTime = 0;
            audio.volume = 0.25;
            audio.play().catch(() => {});
        }
    } catch(e) {}
};

// Tactical audio feedback for interactive controls
document.addEventListener('click', (e) => {
    if (e.target.closest('.cyber-btn, .nav-item, .theme-card, .audio-btn, .progress-step, .bookmark-btn, .mobile-nav-btn, .mbn-item, .mobile-toggle, .mobile-close, .lang-selected-btn, .lang-option-card')) {
        window.playClickSound();
    }
});

// --- Localization Logic ---
let currentLang = localStorage.getItem('eclipse_lang') || 'en';

function getT(key) {
    if (!window.TRANSLATIONS) return key;
    return window.TRANSLATIONS[currentLang][key] || window.TRANSLATIONS['en'][key] || key;
}

function updateUIStrings() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.placeholder = getT('search_placeholder');
    
    // Sidebar footer
    const footerLines = document.querySelectorAll('.sidebar-footer p');
    if (footerLines.length >= 2) {
        footerLines[0].innerHTML = `<strong>${getT('system_status')}:</strong> ${getT('online')}`;
        footerLines[1].textContent = getT('data_source');
    }

    // Breadcrumbs
    const dbSpan = document.querySelector('.breadcrumbs span:first-child');
    if (dbSpan) dbSpan.textContent = getT('database');
    
    const indexSpan = document.getElementById('current-category');
    if (indexSpan && indexSpan.textContent === 'INDEX') indexSpan.textContent = getT('index');

    // Refresh current article if open
    if (window.currentDrug) {
        loadArticle(window.currentDrug.id);
    } else {
        updateWelcomeScreen();
    }

    // Update custom lang selector text
    const selectedValue = document.getElementById('langSelectedValue');
    if (selectedValue) selectedValue.innerText = currentLang.toUpperCase();
}

// --- Google Translate Bridge & Synchronization ---
function setGoogleTranslateCookie(langCode) {
    try {
        const val = (langCode === 'en' || !langCode) ? '' : `/en/${langCode}`;
        document.cookie = `googtrans=${val}; path=/;`;
        const host = window.location.hostname;
        if (host) {
            document.cookie = `googtrans=${val}; domain=.${host}; path=/;`;
            document.cookie = `googtrans=${val}; domain=${host}; path=/;`;
        }
    } catch(e) {}
}

function triggerGoogleTranslate(langCode) {
    setGoogleTranslateCookie(langCode);
    const googleCombo = document.querySelector('.goog-te-combo');
    if (googleCombo) {
        if (googleCombo.value !== langCode) {
            googleCombo.value = langCode;
            googleCombo.dispatchEvent(new Event('change'));
        }
    } else {
        // If combo is not ready yet, retry gracefully
        setTimeout(() => triggerGoogleTranslate(langCode), 400);
    }
}

function syncPageTranslation() {
    if (currentLang && currentLang !== 'en') {
        const googleCombo = document.querySelector('.goog-te-combo');
        if (googleCombo) {
            // Force GT to re-scan: briefly reset to English, then re-apply target
            googleCombo.value = 'en';
            googleCombo.dispatchEvent(new Event('change'));
            setTimeout(() => {
                googleCombo.value = currentLang;
                googleCombo.dispatchEvent(new Event('change'));
            }, 150);
        } else {
            setGoogleTranslateCookie(currentLang);
            setTimeout(() => triggerGoogleTranslate(currentLang), 500);
        }
    }
}

// Merge external translations into WIKI_DATA
function mergeTranslations() {
    if (!window.DRUG_I18N) return;
    
    function deepMerge(target, source, lang) {
        Object.keys(source).forEach(field => {
            if (typeof source[field] === 'object' && source[field] !== null && !Array.isArray(source[field])) {
                target[`${field}_${lang}`] = source[field];
            } else {
                target[`${field}_${lang}`] = source[field];
            }
        });
    }

    if (!window.WIKI_DATA) {
        console.warn("ECLIPSE_CORE: WIKI_DATA not found during merge.");
        return;
    }
    window.WIKI_DATA.forEach(item => {
        const trans = window.DRUG_I18N[item.id];
        if (trans) {
            Object.keys(trans).forEach(lang => {
                deepMerge(item, trans[lang], lang);
            });
        }
    });
}

// --- Bio-ID Account System ---
let currentUser = safeJsonParse(localStorage.getItem('eclipse_user'), null);

function updateBioIdUI() {
    const btnText = document.getElementById('bioIdText');
    const bioIdBtn = document.getElementById('bioIdBtn');
    if (currentUser) {
        if (btnText) btnText.innerText = `OPERATOR: ${currentUser.username.toUpperCase()}`;
        if (bioIdBtn) bioIdBtn.classList.add('authenticated');
    } else {
        if (btnText) btnText.innerText = 'ENROLL_BIO_ID';
        if (bioIdBtn) bioIdBtn.classList.remove('authenticated');
    }
}

function initBioIdSystem() {
    const bioIdBtn = document.getElementById('bioIdBtn');
    const bioModal = document.getElementById('bio-id-modal');
    const cancelBtn = document.getElementById('cancel-enroll-btn');
    const confirmBtn = document.getElementById('confirm-enroll-btn');
    const tabLogin = document.getElementById('tab-login');
    const tabSignup = document.getElementById('tab-signup');
    const modalTitle = document.getElementById('modal-title');
    const authStatus = document.getElementById('auth-status');
    
    let mode = 'login'; // 'login' or 'signup'

    const switchMode = (newMode) => {
        mode = newMode;
        if (mode === 'login') {
            tabLogin.classList.add('active');
            tabSignup.classList.remove('active');
            modalTitle.innerText = 'SYSTEM ACCESS';
            modalTitle.setAttribute('data-text', 'SYSTEM ACCESS');
            confirmBtn.innerText = 'VERIFY_ID';
        } else {
            tabSignup.classList.add('active');
            tabLogin.classList.remove('active');
            modalTitle.innerText = 'BIO ENROLLMENT';
            modalTitle.setAttribute('data-text', 'BIO ENROLLMENT');
            confirmBtn.innerText = 'ENROLL_ID';
        }
        authStatus.innerText = '';
    };

    tabLogin.onclick = () => switchMode('login');
    tabSignup.onclick = () => switchMode('signup');
    
    bioIdBtn.onclick = () => {
        if (currentUser) {
            showConfirm(`SYSTEM_LOGOUT: DISCONNECT BIO-ID [${currentUser.username}]?`, () => {
                currentUser = null;
                localStorage.removeItem('eclipse_user');
                updateBioIdUI();
                goHome();
            });
        } else {
            switchMode('login');
            bioModal.style.display = 'flex';
            const userField = document.getElementById('bio-username');
            if (userField) setTimeout(() => userField.focus(), 50);
        }
    };

    cancelBtn.onclick = () => {
        bioModal.style.display = 'none';
    };

    bioModal.onclick = (e) => {
        if (e.target === bioModal) bioModal.style.display = 'none';
    };

    const userField = document.getElementById('bio-username');
    const passField = document.getElementById('bio-password');
    [userField, passField].forEach(el => {
        if (el) el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') confirmBtn.click();
        });
    });

    confirmBtn.onclick = async () => {
        const username = (document.getElementById('bio-username').value || '').trim();
        const pass = document.getElementById('bio-password').value || '';

        if (username.length < 3 || pass.length < 4) {
            authStatus.innerHTML = '<span style="color: var(--red)">ERROR: IDENTIFIER STRINGS TOO SHORT</span>';
            return;
        }

        confirmBtn.innerText = 'VERIFYING...';
        confirmBtn.disabled = true;

        let success = false;

        if (mode === 'login') {
            if (username.toUpperCase() === 'ADMIN' && pass === 'ECLIPSE_MASTER') {
                currentUser = { username: 'Admin', access: 'admin', enrolled: 'SYSTEM_GENESIS' };
                success = true;
            } else if (sb) {
                const { data } = await sb.from('users').select('*').eq('username', username).eq('password', pass).single();
                if (data) {
                    currentUser = { username: data.username, access: data.access, enrolled: data.created_at };
                    success = true;
                } else {
                    authStatus.innerHTML = '<span style="color: var(--red)">ERROR: CLOUD_SYNC_INVALID_ID</span>';
                }
            } else {
                const stored = safeJsonParse(localStorage.getItem('eclipse_registered_user'), null);
                if (stored && stored.username === username && stored.password === pass) {
                    currentUser = { username: stored.username, access: stored.access, enrolled: stored.enrolled };
                    success = true;
                } else {
                    authStatus.innerHTML = '<span style="color: var(--red)">ERROR: INVALID_LOCAL_ID (Or switch to ENROLL tab)</span>';
                }
            }
        } else {
            if (sb) {
                const { data, error } = await sb.from('users').insert([{ username, password: pass, access: 'standard' }]).select();
                if (error) {
                    authStatus.innerHTML = `<span style="color: var(--red)">ERROR: CLOUD_SYNC_FAILED [${escapeHtml(error.message)}]</span>`;
                } else {
                    currentUser = { username: data[0].username, access: data[0].access, enrolled: data[0].created_at };
                    success = true;
                }
            } else {
                const newUser = { username, password: pass, access: 'standard', enrolled: new Date().toISOString() };
                localStorage.setItem('eclipse_registered_user', JSON.stringify(newUser));
                currentUser = { username: newUser.username, access: newUser.access, enrolled: newUser.enrolled };
                success = true;
            }
        }

        if (success) {
            localStorage.setItem('eclipse_user', JSON.stringify(currentUser));
            setTimeout(() => {
                bioModal.style.display = 'none';
                confirmBtn.innerText = mode === 'login' ? 'VERIFY_ID' : 'ENROLL_ID';
                confirmBtn.disabled = false;
                updateBioIdUI();
                goHome();
                showNotify(`SUCCESS: BIO-ID [${currentUser.username.toUpperCase()}] SYNCHRONIZED.`, 'success');
            }, 500);
        } else {
            confirmBtn.innerText = mode === 'login' ? 'VERIFY_ID' : 'ENROLL_ID';
            confirmBtn.disabled = false;
        }
    };

    updateBioIdUI();
}

function initApp() {
    applySidebarStagger();
    startUptimeCounter();
    initBackToTop();
    initTrackSelector();
    mergeTranslations();
    updateUIStrings();
    
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) {
        if (window.innerWidth <= 1024) {
            sidebar.classList.add('collapsed');
        } else {
            sidebar.classList.remove('collapsed');
        }
    }
    
    // Verify Data Integrity
    console.log("ECLIPSE_CORE: Verifying data presence...");
    const checkData = () => {
        if (!window.WIKI_DATA || !window.CATEGORIES) {
            console.error("ECLIPSE_CORE: CRITICAL DATA MISSING");
            showNotify("CRITICAL: DATABASE OFFLINE", "error");
            return false;
        }
        return true;
    };

    const tryRender = (retries = 0) => {
        if (!checkData() && retries < 20) {
            console.log(`ECLIPSE_CORE: Retrying database connection... (${retries})`);
            setTimeout(() => tryRender(retries + 1), 500);
            return;
        }
        
        try {
            renderSidebar(); applySidebarStagger();
        } catch (e) {
            console.error("ECLIPSE_CORE: renderSidebar failed", e);
        }
    };
    
    tryRender();
    
    try {
        initBioIdSystem();
    } catch (e) {
        console.error("ECLIPSE_CORE: initBioIdSystem failed", e);
    }
    
    // Smoothly reveal the app
    const appWindow = document.querySelector('.app-window');
    if (appWindow) {
        appWindow.style.opacity = '1';
        appWindow.style.filter = 'blur(0)';
    }

    try {
        goHome();
    } catch (e) {
        console.error("ECLIPSE_CORE: goHome failed", e);
    }

    // Persistent Identity Awareness
    const visitCount = parseInt(localStorage.getItem('biotech_visits') || "0");
    const isReturning = visitCount > 0;
    localStorage.setItem('biotech_visits', visitCount + 1);

    // Update Welcome Screen with Identity Greeting
    const welcomeTitle = document.querySelector('.empty-state h2');
    const welcomeText = document.querySelector('.empty-state p');
    if (welcomeTitle) {
        welcomeTitle.innerText = isReturning ? "WELCOME BACK, ADMIN" : "WELCOME, NEW SUBJECT";
        welcomeTitle.setAttribute('data-text', welcomeTitle.innerText);
    }
    if (welcomeText && isReturning) {
        welcomeText.innerText = "Your previous research sessions have been synchronized. The biotech databank is ready for further inquiries.";
    }
}

// Initial UI setup
document.addEventListener('DOMContentLoaded', () => {
    const appWindow = document.querySelector('.app-window');
    if (appWindow) {
        appWindow.style.opacity = '0'; // Start hidden
        appWindow.style.filter = 'blur(20px)';
        appWindow.style.pointerEvents = 'none'; // Non-interactable until boot
    }
    attachInitListener();
    

    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        // --- Autocomplete Dropdown ---
        let acDropdown = null;
        let acIndex = -1;
        let acResults = [];

        function getIcon(item) {
            return getCategoryMeta(item.category).icon;
        }

        function buildDropdown(results) {
            if (acDropdown) acDropdown.remove();
            if (!results.length) return;
            acDropdown = document.createElement('div');
            acDropdown.className = 'search-autocomplete';
            acIndex = -1;

            results.forEach((item, i) => {
                const row = document.createElement('div');
                row.className = 'ac-item';
                row.dataset.idx = i;
                const aka = item.aka ? `<span class="ac-aka">${escapeHtml(item.aka.split(',')[0].trim())}</span>` : '';
                row.innerHTML = `
                    <span class="ac-icon"><i class="fas fa-${getIcon(item)}"></i></span>
                    <span class="ac-body">
                        <span class="ac-name">${highlightMatch(item.name, searchInput.value)}</span>
                        ${aka}
                    </span>
                    <span class="ac-badge">${escapeHtml(item.type || 'DATA')}</span>
                `;
                row.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    selectResult(item);
                });
                row.addEventListener('mouseover', () => setActive(i));
                acDropdown.appendChild(row);
            });

            searchInput.parentElement.appendChild(acDropdown);
        }

        function highlightMatch(text, query) {
            const safeText = escapeHtml(text);
            if (!query) return safeText;
            const idx = text.toLowerCase().indexOf(query.toLowerCase());
            if (idx === -1) return safeText;
            return escapeHtml(text.slice(0, idx)) +
                `<mark class="ac-highlight">${escapeHtml(text.slice(idx, idx + query.length))}</mark>` +
                escapeHtml(text.slice(idx + query.length));
        }

        function setActive(i) {
            acIndex = i;
            if (!acDropdown) return;
            acDropdown.querySelectorAll('.ac-item').forEach((el, j) => {
                el.classList.toggle('active', j === i);
                if (j === i) el.scrollIntoView({ block: 'nearest' });
            });
        }

        function closeDropdown() {
            if (acDropdown) { acDropdown.remove(); acDropdown = null; }
            acIndex = -1;
            acResults = [];
        }

        function selectResult(item) {
            searchInput.value = '';
            renderSidebar('');
            closeDropdown();
            loadArticle(item.id);
        }

        searchInput.addEventListener('input', (e) => {
            const term = e.target.value.trim().toLowerCase();
            renderSidebar(e.target.value);

            if (!term || term.length < 1) { closeDropdown(); return; }

            acResults = WIKI_DATA.filter(item => {
                const estersStr = item.esters ? (Array.isArray(item.esters) ? item.esters.join(' ') : item.esters) : '';
                const hay = `${item.name} ${item.aka || ''} ${item.type} ${item.category} ${estersStr}`.toLowerCase();
                return hay.includes(term);
            })
            .sort((a, b) => {
                // Exact name start = highest priority
                const aStart = a.name.toLowerCase().startsWith(term);
                const bStart = b.name.toLowerCase().startsWith(term);
                if (aStart && !bStart) return -1;
                if (!aStart && bStart) return 1;
                return a.name.localeCompare(b.name);
            })
            .slice(0, 8);

            buildDropdown(acResults);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (!acDropdown) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(acIndex + 1, acResults.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(acIndex - 1, 0)); }
            else if (e.key === 'Enter') { 
                e.preventDefault(); 
                if (acIndex >= 0 && acResults[acIndex]) selectResult(acResults[acIndex]); 
                else if (acResults && acResults.length > 0) selectResult(acResults[0]);
            }
            else if (e.key === 'Escape') { closeDropdown(); searchInput.blur(); }
        });

        searchInput.addEventListener('blur', () => setTimeout(closeDropdown, 150));
        searchInput.addEventListener('focus', (e) => { if (e.target.value.trim()) e.target.dispatchEvent(new Event('input')); });
    }

    
    // Luxury Language Dropdown Logic
    const customSelect = document.getElementById('langCustomSelect');
    const selectedValue = document.getElementById('langSelectedValue');
    const options = document.querySelectorAll('.lang-option, .lang-option-card');

    if (customSelect && selectedValue) {
        selectedValue.innerText = currentLang.toUpperCase();
        
        // Mark initial active option
        options.forEach(opt => {
            if (opt.dataset.value === currentLang) opt.classList.add('active');
            else opt.classList.remove('active');
        });

        customSelect.addEventListener('click', (e) => {
            e.stopPropagation();
            customSelect.classList.toggle('active');
        });

        options.forEach(opt => {
            opt.addEventListener('click', (e) => {
                e.stopPropagation();
                const val = opt.dataset.value;
                currentLang = val;
                localStorage.setItem('eclipse_lang', currentLang);
                selectedValue.innerText = currentLang.toUpperCase();
                
                options.forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                
                if (window.playClickSound) window.playClickSound();

                if (typeof mergeTranslations === 'function') mergeTranslations();
                updateUIStrings();
                const searchInput = document.getElementById('searchInput');
                renderSidebar(searchInput ? searchInput.value : '');
                
                // Immediately re-render active article in new language
                if (window.currentActiveItem && typeof loadArticle === 'function') {
                    loadArticle(window.currentActiveItem);
                } else if (window.currentDrug && window.currentDrug.id && typeof loadArticle === 'function') {
                    loadArticle(window.currentDrug.id);
                }
                
                // Trigger Google Translate background sync
                triggerGoogleTranslate(val);
                
                customSelect.classList.remove('active');
            });
        });

        // Close on outside click
        document.addEventListener('click', (e) => {
            if (!customSelect.contains(e.target)) {
                customSelect.classList.remove('active');
            }
        });
    }

    // Sidebar Toggle Logic (TAB Key & Mobile Toggle)
    const sidebar = document.querySelector('.sidebar');
    const mobileToggle = document.getElementById('mobile-menu-toggle');

    const toggleSidebar = () => {
        if (!sidebar) return;
        sidebar.classList.toggle('collapsed');
        console.log("ECLIPSE_CORE: Sidebar toggled", sidebar.classList.contains('collapsed'));
        if (window.updateSidebarNavState) window.updateSidebarNavState();
    };

    if (mobileToggle) {
        mobileToggle.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleSidebar();
        });
    }
    
    const mobileOverlay = document.getElementById('mobile-sidebar-overlay');
    if (mobileOverlay) {
        mobileOverlay.addEventListener('click', () => {
            if (sidebar) sidebar.classList.add('collapsed');
            if (window.updateSidebarNavState) window.updateSidebarNavState();
        });
    }

    const sidebarClose = document.getElementById('sidebar-close');
    if (sidebarClose) {
        sidebarClose.addEventListener('click', () => {
            if (sidebar) sidebar.classList.add('collapsed');
            if (window.updateSidebarNavState) window.updateSidebarNavState();
        });
    }

    // Consolidated Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable;

        // Tab: Toggle Sidebar
        if (e.key === 'Tab' && !isInput) {
            e.preventDefault();
            if (sidebar) {
                sidebar.classList.toggle('collapsed');
                if (window.updateSidebarNavState) window.updateSidebarNavState();
            }
        }

        // "/" or Ctrl+K / Cmd+K: Focus Search Bar
        if (((e.key === '/' && !isInput) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
            e.preventDefault();
            if (window.innerWidth <= 768 && typeof window.mbnOpenSearch === 'function') {
                window.mbnOpenSearch();
            } else {
                const searchInput = document.getElementById('searchInput');
                if (searchInput) {
                    if (sidebar && sidebar.classList.contains('collapsed')) {
                        sidebar.classList.remove('collapsed');
                        if (window.updateSidebarNavState) window.updateSidebarNavState();
                    }
                    searchInput.focus();
                    searchInput.select();
                }
            }
        }

        // Escape: Dismiss active overlays, search, theme panel, and modals
        if (e.key === 'Escape') {
            const themePanel = document.getElementById('theme-panel');
            const themeOverlay = document.getElementById('theme-panel-overlay');
            if (themePanel && themePanel.classList.contains('open')) {
                themePanel.classList.remove('open');
                if (themeOverlay) themeOverlay.classList.remove('open');
            }

            ['bio-id-modal', 'confirm-modal'].forEach(id => {
                const m = document.getElementById(id);
                if (m && m.style.display !== 'none') m.style.display = 'none';
            });
            const visualsModal = document.getElementById('visualsModal');
            if (visualsModal) visualsModal.classList.remove('active');
            const donationModal = document.getElementById('donation-modal');
            if (donationModal) donationModal.classList.remove('active');

            if (typeof window.mbnCloseSearch === 'function') {
                window.mbnCloseSearch();
            }

            document.querySelectorAll('.search-autocomplete').forEach(el => el.remove());

            if (window.innerWidth <= 1024 && sidebar && !sidebar.classList.contains('collapsed')) {
                sidebar.classList.add('collapsed');
                if (window.updateSidebarNavState) window.updateSidebarNavState();
            }
        }
    });

    // --- Back to Top Logic ---
    const backToTopBtn = document.getElementById('back-to-top');
    const scrollArea = document.getElementById('article-mount');

    if (backToTopBtn && scrollArea) {
        scrollArea.addEventListener('scroll', () => {
            if (scrollArea.scrollTop > 300) {
                backToTopBtn.classList.add('visible');
            } else {
                backToTopBtn.classList.remove('visible');
            }
        });

        backToTopBtn.addEventListener('click', () => {
            scrollArea.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // --- High-Performance Fluid Draggable Mobile Sidebar Interaction ---
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let isDraggingSidebar = false;
    let canStartDrag = false;
    let dragDirection = null; // null | 'horizontal' | 'vertical'
    const sidebarEdgeThreshold = 44; // Zone for edge swipe open

    document.addEventListener('touchstart', (e) => {
        if (window.innerWidth > 1024 || !sidebar) return;
        
        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        touchStartTime = Date.now();
        isDraggingSidebar = false;
        dragDirection = null;
        
        const isCollapsed = sidebar.classList.contains('collapsed');
        
        // Allowed to start drag if:
        // 1. Sidebar is collapsed AND touch begins near the left screen edge
        // 2. Sidebar is OPEN (can swipe anywhere leftwards to dismiss)
        if (isCollapsed && touchStartX <= sidebarEdgeThreshold) {
            canStartDrag = true;
        } else if (!isCollapsed) {
            canStartDrag = true;
        } else {
            canStartDrag = false;
        }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (!canStartDrag || !sidebar) return;
        
        const touch = e.touches[0];
        const currentX = touch.clientX;
        const currentY = touch.clientY;
        const dx = currentX - touchStartX;
        const dy = currentY - touchStartY;
        
        // Disambiguate intention if not yet locked
        if (dragDirection === null) {
            if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 7) {
                // User is scrolling the page vertically! Release drag completely
                dragDirection = 'vertical';
                canStartDrag = false;
                return;
            } else if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 7) {
                // User is dragging horizontally!
                const isCollapsed = sidebar.classList.contains('collapsed');
                // If collapsed and dragging left, ignore
                if (isCollapsed && dx <= 0) {
                    dragDirection = 'vertical';
                    canStartDrag = false;
                    return;
                }
                dragDirection = 'horizontal';
                isDraggingSidebar = true;
                sidebar.classList.add('dragging');
            }
        }
        
        if (dragDirection === 'horizontal' && isDraggingSidebar) {
            if (e.cancelable) e.preventDefault();
            
            const isCollapsed = sidebar.classList.contains('collapsed');
            const sidebarWidth = sidebar.getBoundingClientRect().width || 300;
            
            let translate = 0;
            if (isCollapsed) {
                translate = Math.min(0, Math.max(-sidebarWidth, -sidebarWidth + dx));
            } else {
                translate = Math.min(0, Math.max(-sidebarWidth, dx));
            }
            
            sidebar.style.transform = `translateX(${translate}px)`;
        }
    }, { passive: false });

    document.addEventListener('touchend', (e) => {
        if (!canStartDrag || !sidebar) {
            canStartDrag = false;
            dragDirection = null;
            return;
        }
        
        if (isDraggingSidebar) {
            isDraggingSidebar = false;
            sidebar.classList.remove('dragging');
            sidebar.style.transform = ''; 
            
            const touchEndX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : touchStartX;
            const deltaX = touchEndX - touchStartX;
            const dt = Math.max(1, Date.now() - touchStartTime);
            const velocityX = deltaX / dt; // px per ms
            const sidebarWidth = sidebar.getBoundingClientRect().width || 300;
            const threshold = sidebarWidth * 0.25; // 25% threshold
            
            const isCollapsed = sidebar.classList.contains('collapsed');
            
            if (isCollapsed) {
                // Open if dragged past 25% OR fast right flick
                if (deltaX > threshold || (velocityX > 0.35 && deltaX > 25)) {
                    sidebar.classList.remove('collapsed');
                    if (window.updateSidebarNavState) window.updateSidebarNavState();
                }
            } else {
                // Close if dragged left past 25% OR fast left flick
                if (deltaX < -threshold || (velocityX < -0.35 && deltaX < -25)) {
                    sidebar.classList.add('collapsed');
                    if (window.updateSidebarNavState) window.updateSidebarNavState();
                }
            }
        }
        
        canStartDrag = false;
        dragDirection = null;
    });
});

function updateWelcomeScreen() {
    const mount = document.getElementById('article-mount');
    if (!mount) return;
    mount.classList.remove('article-loading');
    void mount.offsetWidth; // trigger reflow
    mount.classList.add('article-loading');
    const emptyState = mount.querySelector('.empty-state');
    if (emptyState) {
        const glitchSmall = emptyState.querySelector('.glitch-small');
        if (glitchSmall) {
            glitchSmall.textContent = getT('awaiting_input');
            glitchSmall.setAttribute('data-text', getT('awaiting_input'));
        }
        const p = emptyState.querySelector('p');
        if (p) p.textContent = getT('welcome_desc');
    }
}

window.cleanupHologram = function() {
    if (window.holoRequestID) {
        cancelAnimationFrame(window.holoRequestID);
        window.holoRequestID = null;
    }
    if (window._holoResizeObserver) {
        try { window._holoResizeObserver.disconnect(); } catch(e) {}
        window._holoResizeObserver = null;
    }
    if (window.holoRenderer) {
        try { window.holoRenderer.dispose(); } catch(e) {}
        window.holoRenderer = null;
    }
};

window.goHome = function() {
    window.cleanupHologram();
    if (window._homeCarouselTimer) {
        clearInterval(window._homeCarouselTimer);
        window._homeCarouselTimer = null;
    }
    window.currentActiveItem = null;
    window.currentDrug = null;

    if (window.mbnSetActive) window.mbnSetActive('mbn-home');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const catEl = document.getElementById('current-category');
    if (catEl) catEl.innerText = getT('index').toUpperCase();

    const mount = document.getElementById('article-mount');
    if (!mount) return;

    // ── Featured compounds (verified existing IDs) ──────────────────────────
    const FEATURED_IDS = ['testosterone_enanthate', 'oxandrolone', 'somatropin', 'nandrolone_decanoate', 'modafinil', 'mk677', 'bpc157'];
    const featured = FEATURED_IDS.map(id => WIKI_DATA.find(d => d.id === id)).filter(Boolean);
    if (featured.length < 4) {
        const extra = WIKI_DATA.filter(d => !featured.includes(d)).slice(0, 6 - featured.length);
        featured.push(...extra);
    }

    // ── Recent history ─────────────────────────────────────────────────────
    const recentIds = safeJsonParse(localStorage.getItem('eclipse_history'), []);
    const recent = recentIds.slice(0, 6).map(id => WIKI_DATA.find(d => d.id === id)).filter(Boolean);

    // ── Stats ──────────────────────────────────────────────────────────────
    const totalCompounds = WIKI_DATA.length;
    const totalCategories = Object.keys(CATEGORIES).length;
    const vaultItemsCount = safeJsonParse(localStorage.getItem('eclipse_vault'), []).length + bookmarkedCompounds.size;

    // ── Category quick tiles (all 19 categories mapped cleanly) ───────────
    const catTiles = Object.entries(CATEGORIES).map(([key, cat]) => {
        const count = WIKI_DATA.filter(d => d.category === key).length;
        const meta = getCategoryMeta(key);
        const catName = getT(`cat_${key}`) !== `cat_${key}` ? getT(`cat_${key}`) : cat.name;
        return `
            <div class="home-cat-tile" onclick="filterHomeCategory('${key}')" style="--cat-color:${meta.color}">
                <i class="fas fa-${meta.icon}" style="color:${meta.color}"></i>
                <div class="home-cat-name">${escapeHtml(catName)}</div>
                <div class="home-cat-count">${count}</div>
            </div>`;
    }).join('');

    // ── Clinical Suite Launchers ───────────────────────────────────────────
    const CLINICAL_SUITE = [
        { title: 'Cycle Architect & PK',  sub: 'Stack builder + ester curve engine', icon: 'fa-dna',          color: '#b5ff4d', fn: 'loadCoachView()' },
        { title: 'Recon & Syringe Lab',   sub: 'Peptide / IU dosage + barrel gauge', icon: 'fa-syringe',      color: '#00f0ff', fn: 'loadReconView()', badge: 'NEW' },
        { title: 'Bloodwork Analyzer',    sub: '12-marker panel & interventions',    icon: 'fa-vials',        color: '#ff3a5c', fn: 'loadBloodworkView()' },
        { title: 'Compound Matrix',       sub: 'Head-to-head radar & toxicity check',icon: 'fa-balance-scale',color: '#00d4ff', fn: 'loadCompareView()' },
        { title: 'PCT Clearance Calc',    sub: 'Half-life decay chart & SERM window',icon: 'fa-clock',        color: '#ff55aa', fn: 'loadPCTView()' },
        { title: 'Eclipse Cortex AI',     sub: 'Heuristic pharmacology assistant',   icon: 'fa-brain',        color: '#00ffaa', fn: 'loadAIView()' },
        { title: 'Pathology Solver',      sub: 'Symptom-to-compound cross-index',    icon: 'fa-stethoscope',  color: '#ff9d00', fn: 'loadPathologyView()' },
        { title: 'Diet & Macro Engine',   sub: 'Anabolic nutrition & meal builder',  icon: 'fa-utensils',     color: '#ffd166', fn: 'loadNutritionView()' },
        { title: 'Synthesis Oracle',      sub: 'Precursors, reagents & stability',   icon: 'fa-flask',        color: '#bf00ff', fn: 'loadSynthesisView()' },
        { title: 'Lab COA Verifier',      sub: 'Simulated HPLC & assay certificate', icon: 'fa-microscope',   color: '#39e58c', fn: 'loadLabVerifierView()' },
        { title: 'Research Vault',        sub: `${vaultItemsCount} saved & pinned records`, icon: 'fa-archive', color: '#38bdf8', fn: 'loadVaultView()' },
        { title: 'Quick Finder',          sub: '3-step compound decision matrix',    icon: 'fa-crosshairs',   color: '#00ffaa', fn: 'loadQuickFinderView()' }
    ];

    const suiteHTML = CLINICAL_SUITE.map(tool => `
        <div class="suite-card" onclick="${tool.fn}" style="--tool-color: ${tool.color}">
            <div class="suite-icon" style="color:${tool.color}; border-color:${tool.color}33; background:${tool.color}14">
                <i class="fas ${tool.icon}"></i>
            </div>
            <div class="suite-meta">
                <div class="suite-title">${tool.title}${tool.badge ? `<span class="suite-badge">${tool.badge}</span>` : ''}</div>
                <div class="suite-sub">${tool.sub}</div>
            </div>
            <i class="fas fa-chevron-right suite-arrow"></i>
        </div>
    `).join('');

    // ── Carousel cards ─────────────────────────────────────────────────────
    const carouselCards = featured.map((item, i) => `
        <div class="home-carousel-card ${i===0?'active':''}" data-idx="${i}" onclick="loadArticle('${item.id}')">
            <div class="home-carousel-top">
                <div class="home-carousel-badge">${escapeHtml(item.type)}</div>
                <span class="home-carousel-cat"><i class="fas fa-${getCategoryMeta(item.category).icon}"></i> ${escapeHtml((CATEGORIES[item.category]?.name || item.category).toUpperCase())}</span>
            </div>
            <div class="home-carousel-name">${escapeHtml(item.name)}</div>
            <div class="home-carousel-desc">${escapeHtml((item.overview||'').slice(0,130))}…</div>
            <div class="home-carousel-meta">
                <span>${item.esters ? `<i class="fas fa-capsules"></i> ${escapeHtml(String(item.esters).slice(0,48))}` : `<i class="fas fa-tag"></i> ${escapeHtml(item.id.toUpperCase())}`}</span>
                <span class="home-carousel-cta">VIEW PROFILE →</span>
            </div>
        </div>`).join('');

    const dots = featured.map((_,i) => `<button class="home-carousel-dot ${i===0?'active':''}" data-idx="${i}" aria-label="Slide ${i+1}"></button>`).join('');

    // ── Recent row ─────────────────────────────────────────────────────────
    const recentHTML = recent.length ? `
        <section class="home-section">
            <div class="home-section-header"><i class="fas fa-history"></i> RECENTLY_VIEWED</div>
            <div class="home-recent-row">
                ${recent.map(item => `
                    <div class="home-recent-pill" onclick="loadArticle('${item.id}')">
                        <i class="fas fa-${getCategoryMeta(item.category).icon}" style="color:${getCategoryMeta(item.category).color}"></i>
                        ${escapeHtml(item.name)}
                    </div>`).join('')}
            </div>
        </section>` : '';

    mount.innerHTML = `
        <div class="home-dashboard">

            <!-- Command Center Top Strip -->
            <div class="home-command-bar">
                <div class="home-cmd-identity">
                    <div class="home-cmd-kicker"><span class="pulse-dot"></span> ECLIPSE BIOTECH // SYSTEM COMMAND</div>
                    <h1 class="home-cmd-title">PHARMACOLOGICAL RESEARCH & ANALYTICS CORE</h1>
                </div>
                <button class="home-cmd-search-btn" onclick="window.focusGlobalSearch()">
                    <i class="fas fa-search"></i>
                    <span>Rapid search ${totalCompounds} compounds...</span>
                    <kbd>Ctrl K</kbd>
                </button>
            </div>

            <!-- Stats bar -->
            <div class="home-stats-bar">
                <div class="home-stat">
                    <span class="home-stat-val" id="hs-compounds">0</span>
                    <span class="home-stat-label">COMPOUNDS</span>
                </div>
                <div class="home-stat-divider"></div>
                <div class="home-stat">
                    <span class="home-stat-val" id="hs-cats">0</span>
                    <span class="home-stat-label">CATEGORIES</span>
                </div>
                <div class="home-stat-divider"></div>
                <div class="home-stat">
                    <span class="home-stat-val" style="font-size:1.1rem">v6.0</span>
                    <span class="home-stat-label">ENGINE CORE</span>
                </div>
                <div class="home-stat-divider"></div>
                <div class="home-stat">
                    <span class="home-stat-val" style="color:#39e58c; font-size:0.85rem">● ONLINE</span>
                    <span class="home-stat-label">${currentUser ? 'ID: ' + escapeHtml(currentUser.username.toUpperCase()) : 'LOCAL_GUEST'}</span>
                </div>
            </div>

            <!-- Clinical Suite Grid -->
            <section class="home-section">
                <div class="home-section-header"><i class="fas fa-microchip"></i> CLINICAL_&_ANALYTICAL_SUITE</div>
                <div class="home-suite-grid">${suiteHTML}</div>
            </section>

            <!-- Featured carousel -->
            <section class="home-section">
                <div class="home-section-header">
                    <i class="fas fa-star"></i> FEATURED_COMPOUNDS
                    <div class="carousel-nav-arrows">
                        <button class="carousel-arrow-btn" id="home-prev-slide" title="Previous"><i class="fas fa-chevron-left"></i></button>
                        <button class="carousel-arrow-btn" id="home-next-slide" title="Next"><i class="fas fa-chevron-right"></i></button>
                    </div>
                </div>
                <div class="home-carousel-wrap" id="home-carousel-wrap">
                    <div class="home-carousel" id="home-carousel">
                        ${carouselCards}
                    </div>
                    <div class="home-carousel-dots" id="home-dots">${dots}</div>
                </div>
            </section>

            <!-- Recent -->
            ${recentHTML}

            <!-- Category tiles -->
            <section class="home-section">
                <div class="home-section-header"><i class="fas fa-th"></i> BROWSE_BY_CATEGORY (${totalCategories})</div>
                <div class="home-cat-grid">${catTiles}</div>
            </section>

        </div>
    `;

    // ── Animate stat counters ──────────────────────────────────────────────
    function animateCount(el, target, duration=900) {
        if (!el) return;
        let start = 0;
        const step = Math.max(1, target / (duration / 16));
        const timer = setInterval(() => {
            start = Math.min(start + step, target);
            el.innerText = Math.floor(start);
            if (start >= target) clearInterval(timer);
        }, 16);
    }
    setTimeout(() => {
        animateCount(document.getElementById('hs-compounds'), totalCompounds);
        animateCount(document.getElementById('hs-cats'), totalCategories);
    }, 60);

    // ── Carousel auto-cycle with pause-on-hover & arrows ──────────────────
    let carouselIdx = 0;
    const cards = mount.querySelectorAll('.home-carousel-card');
    const dotBtns = mount.querySelectorAll('.home-carousel-dot');
    const carouselWrap = document.getElementById('home-carousel-wrap');

    function setCarouselSlide(i) {
        if (!cards.length) return;
        const target = (i + cards.length) % cards.length;
        cards.forEach((c,j) => c.classList.toggle('active', j===target));
        dotBtns.forEach((d,j) => d.classList.toggle('active', j===target));
        carouselIdx = target;
    }

    const startCarouselCycle = () => {
        if (window._homeCarouselTimer) clearInterval(window._homeCarouselTimer);
        window._homeCarouselTimer = setInterval(() => {
            if (!document.getElementById('home-carousel')) {
                clearInterval(window._homeCarouselTimer);
                return;
            }
            setCarouselSlide(carouselIdx + 1);
        }, 4500);
    };

    dotBtns.forEach((d,i) => d.addEventListener('click', (e) => {
        e.stopPropagation();
        setCarouselSlide(i);
        startCarouselCycle();
    }));

    const prevBtn = document.getElementById('home-prev-slide');
    const nextBtn = document.getElementById('home-next-slide');
    if (prevBtn) prevBtn.onclick = () => { setCarouselSlide(carouselIdx - 1); startCarouselCycle(); };
    if (nextBtn) nextBtn.onclick = () => { setCarouselSlide(carouselIdx + 1); startCarouselCycle(); };

    if (carouselWrap) {
        carouselWrap.addEventListener('mouseenter', () => { if (window._homeCarouselTimer) clearInterval(window._homeCarouselTimer); });
        carouselWrap.addEventListener('mouseleave', startCarouselCycle);
    }
    startCarouselCycle();
};

window.focusGlobalSearch = function() {
    if (window.innerWidth <= 1024 && typeof window.mbnOpenSearch === 'function') {
        window.mbnOpenSearch();
        return;
    }
    const sidebar = document.querySelector('.sidebar');
    const searchInput = document.getElementById('searchInput');
    if (sidebar && sidebar.classList.contains('collapsed')) {
        sidebar.classList.remove('collapsed');
        if (window.updateSidebarNavState) window.updateSidebarNavState();
    }
    if (searchInput) {
        searchInput.focus();
        searchInput.select();
    }
};

window._openSidebarCats = window._openSidebarCats || new Set(['anabolic', 'peptides', 'ancillaries']);

// Filter home by category — expand & scroll sidebar to that cat
window.filterHomeCategory = function(catKey) {
    window._openSidebarCats.add(catKey);
    renderSidebar(document.getElementById('searchInput')?.value || '');
    const navEl = document.getElementById('sidebar-nav');
    if (!navEl) return;
    const header = navEl.querySelector(`.nav-category[data-cat="${catKey}"]`);
    if (header) header.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const sidebar = document.querySelector('.sidebar');
    if (sidebar && sidebar.classList.contains('collapsed')) {
        sidebar.classList.remove('collapsed');
        if (window.updateSidebarNavState) window.updateSidebarNavState();
    }
};

// -------------------------

// Render Sidebar helper
function renderSidebar(filter = '') {
    const navEl = document.getElementById('sidebar-nav');
    if (!navEl) return;
    navEl.innerHTML = '';
    
    const categories = window.CATEGORIES || {};
    const wikiData = window.WIKI_DATA || [];
    const currentLang = localStorage.getItem('eclipse_lang') || 'en';
    const isFiltering = filter.trim() !== '';

    // 1. Pin Clinical Suite Utilities at Top (when not filtering)
    if (!isFiltering) {
        const utilHeader = document.createElement('div');
        utilHeader.className = 'nav-category nav-category-toggle open';
        utilHeader.innerHTML = `<span style="color:var(--accent2)">CLINICAL_SUITE</span> <i class="fas fa-chevron-down cat-chevron"></i>`;
        const utilBody = document.createElement('div');
        utilBody.className = 'nav-category-body open';

        utilHeader.onclick = () => {
            const isOpen = utilBody.classList.toggle('open');
            utilHeader.classList.toggle('open', isOpen);
        };

        const UTILITIES = [
            { id: 'ai-nav-btn',        label: '> _ECLIPSE_AI',        color: 'var(--accent)',  fn: () => loadAIView() },
            { id: 'coach-nav-btn',     label: '> _CYCLE_ARCHITECT',   color: 'var(--accent2)', fn: () => loadCoachView() },
            { id: 'recon-nav-btn',     label: '> _RECON_SYRINGE_LAB', color: '#00f0ff',        fn: () => loadReconView() },
            { id: 'matrix-nav-btn',    label: '> _COMPOUND_MATRIX',   color: '#00d4ff',        fn: () => loadCompareView() },
            { id: 'bloodwork-nav-btn', label: '> _BLOODWORK_LAB',     color: '#ff3a5c',        fn: () => loadBloodworkView() },
            { id: 'pct-nav-btn',       label: '> _PCT_CALCULATOR',    color: '#ff55aa',        fn: () => loadPCTView() },
            { id: 'vault-nav-btn',     label: '> _RESEARCH_VAULT',    color: '#38bdf8',        fn: () => loadVaultView() },
            { id: 'pathology-nav-btn', label: '> _PATHOLOGY_SOLVER',  color: '#ff9d00',        fn: () => loadPathologyView() },
            { id: 'finder-nav-btn',    label: '> _QUICK_FINDER',      color: '#00ffaa',        fn: () => loadQuickFinderView() },
            { id: 'synthesis-nav-btn', label: '> _SYNTHESIS_ORACLE',  color: '#bf00ff',        fn: () => loadSynthesisView() },
            { id: 'nutrition-nav-btn', label: '> _DIET_PLANNER',      color: '#ffd166',        fn: () => loadNutritionView() },
            { id: 'lab-nav-btn',       label: '> _LAB_VERIFIER',      color: '#39e58c',        fn: () => loadLabVerifierView() },
            { id: 'logs-nav-btn',      label: '> _SYSTEM_LOGS',       color: '#ff9d00',        fn: () => loadChangelogView() }
        ];

        UTILITIES.forEach(u => {
            const btn = document.createElement('div');
            btn.className = 'nav-item utility-nav-item';
            btn.id = u.id;
            btn.innerText = u.label;
            btn.style.color = u.color;
            btn.onclick = u.fn;
            utilBody.appendChild(btn);
        });

        navEl.appendChild(utilHeader);
        navEl.appendChild(utilBody);
        updateVaultNavBadge();

        const idxDivider = document.createElement('div');
        idxDivider.className = 'nav-section-divider';
        idxDivider.innerText = `COMPOUND DATABANK (${wikiData.length})`;
        navEl.appendChild(idxDivider);
    }

    // 2. Render Dynamic Compound Categories (Collapsible when unfiltered, auto-open when searching)
    for (const [catKey, catData] of Object.entries(categories)) {
        try {
            const items = wikiData.filter(item => {
                if (!item) return false;
                const searchStr = (filter || "").toLowerCase();
                const nameMatch = (item.name || "").toLowerCase().includes(searchStr);
                const idMatch = (item.id || "").toLowerCase().includes(searchStr);
                const folderMatch = (item.folder || "").toLowerCase().includes(searchStr);
                const akaMatch = (item.aka || "").toLowerCase().includes(searchStr);
                const estersMatch = (Array.isArray(item.esters) ? item.esters.join(' ') : (item.esters || "")).toLowerCase().includes(searchStr);
                return item.category === catKey && (nameMatch || idMatch || folderMatch || akaMatch || estersMatch);
            });

            if (items.length > 0) {
                const isCatOpen = isFiltering || window._openSidebarCats.has(catKey);
                const meta = getCategoryMeta(catKey);
                const header = document.createElement('div');
                header.className = 'nav-category nav-category-toggle' + (isCatOpen ? ' open' : '');
                header.dataset.cat = catKey;
                const catName = getT(`cat_${catKey}`) !== `cat_${catKey}` ? getT(`cat_${catKey}`) : catData.name;
                header.innerHTML = `
                    <span class="cat-title-wrap"><i class="fas fa-${meta.icon}" style="color:${meta.color}; margin-right:6px; font-size:10px;"></i>${escapeHtml(catName)}</span>
                    <span class="cat-right-meta"><span class="cat-count">${items.length}</span> <i class="fas fa-chevron-down cat-chevron"></i></span>
                `;

                const catBody = document.createElement('div');
                catBody.className = 'nav-category-body' + (isCatOpen ? ' open' : '');

                header.onclick = () => {
                    const nowOpen = catBody.classList.toggle('open');
                    header.classList.toggle('open', nowOpen);
                    if (nowOpen) window._openSidebarCats.add(catKey);
                    else window._openSidebarCats.delete(catKey);
                };

                navEl.appendChild(header);
                navEl.appendChild(catBody);

                // Group by Folder
                const folders = {};
                const standalone = [];
                items.forEach(item => {
                    if (item.folder) {
                        if (!folders[item.folder]) folders[item.folder] = [];
                        folders[item.folder].push(item);
                    } else {
                        standalone.push(item);
                    }
                });

                const renderNavItem = (item, parentEl, isSub = false) => {
                    const navItemWrapper = document.createElement('div');
                    navItemWrapper.className = 'nav-item-wrapper';
                    
                    const navItem = document.createElement('div');
                    navItem.className = 'nav-item' + (isSub ? ' sub-item' : '') + (window.currentActiveItem === item.id ? ' active' : '');
                    const localizedName = item[`name_${currentLang}`] || item.name;
                    navItem.innerText = localizedName + (item.status === 'discontinued' ? ' ⚠️' : '');
                    navItem.dataset.id = item.id;
                    navItem.onclick = () => loadArticle(item.id);
                    
                    const aiBtn = document.createElement('button');
                    aiBtn.className = 'ai-quick-btn';
                    aiBtn.innerHTML = '<i class="fas fa-robot"></i>';
                    aiBtn.title = `Ask Eclipse about ${item.name}`;
                    aiBtn.onclick = (e) => {
                        e.stopPropagation();
                        triggerAIExplain(item.name);
                    };

                    navItemWrapper.appendChild(navItem);
                    navItemWrapper.appendChild(aiBtn);
                    parentEl.appendChild(navItemWrapper);
                };

                standalone.forEach(item => renderNavItem(item, catBody));

                for (const [folderName, folderItems] of Object.entries(folders)) {
                    const folderDiv = document.createElement('div');
                    folderDiv.className = 'nav-folder' + (isFiltering ? ' open' : '');
                    
                    const folderHead = document.createElement('div');
                    folderHead.className = 'nav-folder-head';
                    folderHead.innerHTML = `
                        <i class="fas fa-folder${isFiltering ? '-open' : ''} folder-icon"></i>
                        <span>${escapeHtml(folderName.toUpperCase())}</span>
                        <i class="fas fa-chevron-right arrow"></i>
                    `;
                    folderHead.onclick = () => {
                        folderDiv.classList.toggle('open');
                        const icon = folderHead.querySelector('.folder-icon');
                        if (folderDiv.classList.contains('open')) {
                            icon.classList.replace('fa-folder', 'fa-folder-open');
                        } else {
                            icon.classList.replace('fa-folder-open', 'fa-folder');
                        }
                    };
                    
                    const folderContent = document.createElement('div');
                    folderContent.className = 'nav-folder-content';
                    if (isFiltering) folderContent.style.maxHeight = 'none';
                    
                    folderItems.forEach(item => renderNavItem(item, folderContent, true));
                    
                    folderDiv.appendChild(folderHead);
                    folderDiv.appendChild(folderContent);
                    catBody.appendChild(folderDiv);
                }
            }
        } catch (err) {
            console.error("ECLIPSE_SIDEBAR: Error rendering category", catKey, err);
        }
    }

    if (!isFiltering) {
        const supportWrap = document.createElement('div');
        supportWrap.className = 'donate-trigger-wrap';
        supportWrap.innerHTML = `
            <button class="cyber-btn donate-trigger" onclick="openDonationModal()">
                <i class="fas fa-heart"></i> _CONTRIBUTE
            </button>
        `;
        navEl.appendChild(supportWrap);
    }

    if (navEl.innerHTML === '') {
        const empty = document.createElement('div');
        empty.className = 'nav-item';
        empty.style.color = 'var(--muted)';
        empty.innerText = !isFiltering ? '> NO_RECORDS_FOUND' : '> NO_MATCHES_FOUND';
        navEl.appendChild(empty);
    }
}

// Modal Logic
function openDonationModal() {
    document.getElementById('donation-modal').classList.add('active');
}

function closeDonationModal() {
    document.getElementById('donation-modal').classList.remove('active');
}

function copyAddress(id) {
    const text = document.getElementById(id).innerText;
    navigator.clipboard.writeText(text).then(() => {
        // Find the button in the same crypto-card
        const codeEl = document.getElementById(id);
        const card = codeEl.closest('.crypto-card');
        const btn = card.querySelector('.copy-btn');
        
        const originalIcon = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-check" style="color: var(--accent2)"></i>';
        setTimeout(() => {
            btn.innerHTML = originalIcon;
        }, 2000);
    });
}
 
function signalTransfer() {
    var modal = document.querySelector('.donation-window');
    if (modal) modal.classList.add('thank-you-active');
}

// Load AI View
function loadAIView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('mbn-ai');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('ai-nav-btn')) document.getElementById('ai-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "ECLIPSE_CORTEX_AI";

    const mount = document.getElementById('article-mount');
    const guestStrip = !currentUser ? `
        <div class="guest-notice-strip">
            <span><i class="fas fa-user-secret"></i> GUEST_RESEARCH_SESSION // Local heuristic engine active</span>
            <button onclick="document.getElementById('bioIdBtn').click()" class="mini-auth-btn">SIGN IN BIO-ID</button>
        </div>` : '';

    const quickPrompts = [
        'Explain Testosterone Enanthate clinical use',
        'Trenbolone risks & toxicity',
        'Anavar dosage and liver impact',
        'How does BPC-157 work?'
    ];

    mount.innerHTML = `
        <div class="ai-chat-container">
            ${guestStrip}
            <div class="ai-header">
                <h2><span class="glitch" data-text="ECLIPSE AI">ECLIPSE AI</span> CORTEX v3.2</h2>
                <p>Query the Eclipse Biotech databanks regarding pharmacology, interactions, and kinetics.</p>
                <div class="ai-prompt-chips">
                    ${quickPrompts.map(p => `<button class="ai-chip-btn" onclick="window.askQuickAI(this.dataset.q)" data-q="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join('')}
                </div>
            </div>
            
            <div class="chat-history" id="chatHistory">
                <div class="chat-msg ai">
                    <div class="msg-sender">ECLIPSE_AI</div>
                    <div class="msg-text">Eclipse Biotech databanks connected. I can analyze clinical profiles, kinetics, and safety data across <strong>${WIKI_DATA.length} compounds</strong>. Select a prompt above or enter any substance query below.</div>
                </div>
            </div>

            <div class="chat-input-area">
                <input type="text" id="aiChatInput" placeholder="Ask about risks, mechanisms, dosages, or compounds..." autocomplete="off">
                <button class="cyber-btn" onclick="submitAIQuery()" style="margin-top: 0; width: 120px; font-size: 12px; padding: 0;">TRANSMIT</button>
            </div>
        </div>
    `;

    setTimeout(() => { 
        const inputEl = document.getElementById('aiChatInput');
        if (inputEl) {
            if (window.innerWidth > 768) inputEl.focus(); 
            inputEl.addEventListener('keypress', (e) => {
                if(e.key === 'Enter') submitAIQuery();
            });
        }
    }, 100);
}

window.askQuickAI = function(promptText) {
    const input = document.getElementById('aiChatInput');
    if (input) {
        input.value = promptText;
        submitAIQuery();
    }
};

// --- AI Cortex Engine Implementation (v3.0) ---
let aiSession = {
    lastCompound: null,
    forcedCompound: null,
    history: []
};

function generateThoughtLog(query) {
    const steps = [
        "INITIALIZING_NEURAL_ROUTINE",
        "DECRYPTING_USER_INPUT",
        "MAPPING_BIOCHEMICAL_SPACE",
        "FILTERING_PHARMACOLOGICAL_DATA",
        "ANALYZING_KINETIC_TRAJECTORY",
        "CROSS_REFERENCING_TOXICITY_MARKERS",
        "FETCHING_CLINICAL_ASSETS",
        "SYNTHESIZING_RESPONSE_MATRIX"
    ];
    // Randomize 3-5 steps
    const count = 3 + Math.floor(Math.random() * 3);
    const shuffled = steps.sort(() => 0.5 - Math.random());
    return shuffled.slice(0, count);
}

window.submitAIQuery = function() {
    try {
        const input = document.getElementById('aiChatInput');
        const query = input.value.trim();
        if(!query) return;

        const history = document.getElementById('chatHistory');
        if(!history) return;
        
        // Add User Message (safely escaped)
        history.insertAdjacentHTML('beforeend', `
            <div class="chat-msg user">
                <div class="msg-sender">USER</div>
                <div class="msg-text">${escapeHtml(query)}</div>
            </div>
        `);

        input.value = '';
        history.scrollTop = history.scrollHeight;

        // Show Thinking / Thought Log
        const typingId = 'typing_' + Date.now();
        const thoughtLog = generateThoughtLog(query);
        
        history.insertAdjacentHTML('beforeend', `
            <div class="chat-msg ai thinking" id="${typingId}">
                <div class="msg-sender">ECLIPSE_AI</div>
                <div class="thought-log" id="${typingId}_log"></div>
                <div class="msg-text typing">PROCESSING<span>.</span><span>.</span><span>.</span></div>
            </div>
        `);
        history.scrollTop = history.scrollHeight;

        // Simulate thinking steps (fast, crisp cadence)
        const logEl = document.getElementById(`${typingId}_log`);
        let stepIdx = 0;
        
        const logInterval = setInterval(() => {
            try {
                if (stepIdx < thoughtLog.length) {
                    if (logEl) logEl.insertAdjacentHTML('beforeend', `<div>> ${escapeHtml(thoughtLog[stepIdx])}</div>`);
                    stepIdx++;
                    history.scrollTop = history.scrollHeight;
                } else {
                    clearInterval(logInterval);
                    finishAIResponse(query, typingId);
                }
            } catch (err) {
                console.error("AI Thought Log Failure:", err);
                clearInterval(logInterval);
            }
        }, 160 + Math.random() * 140);
    } catch (e) {
        console.error("AI Submission Failure:", e);
    }
}

function finishAIResponse(query, typingId) {
    try {
        const history = document.getElementById('chatHistory');
        const typingEl = document.getElementById(typingId);
        if(typingEl) typingEl.remove();

        const response = generateAIResponse(query);
        if (history) {
            const lastName = aiSession.lastCompound ? escapeHtml(aiSession.lastCompound.name) : '';
            const lastId = aiSession.lastCompound ? escapeHtml(aiSession.lastCompound.id) : '';
            history.insertAdjacentHTML('beforeend', `
                <div class="chat-msg ai">
                    <div class="msg-sender">ECLIPSE_AI</div>
                    <div class="msg-text">${response}</div>
                    <div class="msg-actions">
                        <button class="action-btn" onclick="copyToClipboard(this)">COPY_REPORT</button>
                        ${lastName ? `<button class="action-btn" data-compound="${lastName}" onclick="triggerAIExplain(this.dataset.compound)">DEEP_DIVE</button>` : ''}
                        ${lastId ? `<button class="action-btn" onclick="loadArticle('${lastId}')">OPEN_PROFILE</button>` : ''}
                    </div>
                </div>
            `);
            history.scrollTop = history.scrollHeight;
        }
    } catch (e) {
        console.error("AI Response Finishing Failure:", e);
    }
}

window.copyToClipboard = function(btn) {
    const text = btn.closest('.chat-msg').querySelector('.msg-text').innerText;
    navigator.clipboard.writeText(text).then(() => {
        const original = btn.innerText;
        btn.innerText = 'COPIED!';
        btn.style.color = 'var(--green)';
        setTimeout(() => {
            btn.innerText = original;
            btn.style.color = '';
        }, 2000);
    });
}

const COMPOUND_ALIASES = {
    'tren': 'trenbolone',
    'test': 'testosterone',
    'winny': 'stanozolol',
    'winstrol': 'stanozolol',
    'anavar': 'oxandrolone',
    'var': 'oxandrolone',
    'dbol': 'methandrostenolone',
    'dianabol': 'methandrostenolone',
    'deca': 'nandrolone',
    'primo': 'methenolone',
    'mast': 'drostanolone',
    'halo': 'fluoxymesterone',
    'abombs': 'oxymetholone',
    'adrol': 'oxymetholone',
    'hgh': 'somatropin',
    'gh': 'somatropin',
    'slin': 'insulin',
    'aromasin': 'exemestane',
    'arimidex': 'anastrozole',
    'sdrol': 'methasterone',
    'tbol': 'turinabol',
    'npp': 'nandrolone_npp',
    'aya': 'ayahuasca'
};

function triggerAIExplain(compoundName) {
    // Switch to AI View
    loadAIView();
    
    // Slight delay to ensure DOM is ready
    setTimeout(() => {
        const input = document.getElementById('aiChatInput');
        if (input) {
            // Trim and ensure pure string
            const cleanName = compoundName.trim();
            aiSession.forcedCompound = cleanName;
            input.value = `Explain the pharmacological profile, risks, and clinical use of ${cleanName}.`;
            submitAIQuery();
        }
    }, 200);
}

function generateAIResponse(q) {
    let query = q.toLowerCase().replace(/[?.,!]/g, '');
    let identifiedCompound = null;
    let originalTerm = '';

    // Step -1: Forced Override (For button triggers)
    if (aiSession.forcedCompound) {
        const forced = aiSession.forcedCompound.toLowerCase();
        identifiedCompound = WIKI_DATA.find(c => c.name.toLowerCase() === forced || c.id.toLowerCase() === forced);
        if (identifiedCompound) originalTerm = identifiedCompound.name;
        aiSession.forcedCompound = null; // Clear after use
    }

    // Step 0: Priority Direct Match (Exactly matches name or ID)
    if (!identifiedCompound) {
        for (let c of WIKI_DATA) {
        const cName = c.name.toLowerCase();
        if (query.includes(cName) || query.includes(c.id.toLowerCase())) {
            identifiedCompound = c;
            originalTerm = c.name;
            break;
        }
    }
}

    // Step 1: Context Awareness (Follow-up handling)
    if (!identifiedCompound) {
        const isFollowup = query.match(/\bit\b|\bthat\b|\bthis\b/);
        const hasIntent = query.match(/dose|dosage|risk|side effect|mechanism|how does|mg|take|toxic|work/);
        
        if (isFollowup && hasIntent && aiSession.lastCompound) {
            identifiedCompound = aiSession.lastCompound;
            originalTerm = identifiedCompound.name + " (CONTEXTUAL_FOLLOW_UP)";
        }
    }

    // Step 2: Alias Resolution (If not already found by context)
    if (!identifiedCompound) {
        for (const [alias, full] of Object.entries(COMPOUND_ALIASES)) {
            if (query.match(new RegExp(`\\b${alias}\\b`))) {
                identifiedCompound = WIKI_DATA.find(c => c.id.includes(full) || c.name.toLowerCase().includes(full));
                originalTerm = alias.toUpperCase();
                break;
            }
        }
    }

    // Step 3: Direct hits
    if (!identifiedCompound) {
        for (let c of WIKI_DATA) {
            if (query.includes(c.name.toLowerCase()) || query.includes(c.id)) {
                identifiedCompound = c;
                originalTerm = c.name;
                break;
            }
        }
    }

    // Step 4: Fuzzy Matching
    if (!identifiedCompound) {
        const queryWords = query.split(' ');
        for (let word of queryWords) {
            if (word.length < 4) continue;
            for (let c of WIKI_DATA) {
                const name = c.name.toLowerCase();
                if (name.includes(word) || word.includes(name.substring(0, 4))) {
                    identifiedCompound = c;
                    originalTerm = word.toUpperCase() + "? (Assuming " + c.name + ")";
                    break;
                }
            }
            if (identifiedCompound) break;
        }
    }

    if (identifiedCompound) {
        aiSession.lastCompound = identifiedCompound; // Store for next turn
        const c = identifiedCompound;
        const msgHeader = `<div class="msg-meta">[TARGET: ${escapeHtml(originalTerm)}]</div>`;
        const expRange = (c.experimental && (c.experimental.b || c.experimental.a))
            ? `${escapeHtml(c.experimental.b || 'N/A')} — ${escapeHtml(c.experimental.a || 'N/A')}`
            : 'N/A (No experimental performance range documented)';
        
        // --- Full Synthesis Deep Dive (ASK_ECLIPSE trigger) ---
        if (query.includes('pharmacological profile') || query.includes('clinical use') || (query.match(/explain|describe|tell me about|analyze/) && query.length > 20)) {
            let report = `${msgHeader}`;
            report += `<div class="ai-report-section">`;
            report += `<div class="report-header">[REPORT_SUMMARY]</div>`;
            report += `<p>${escapeHtml(c.overview || 'No summary available.')}</p>`;
            report += `</div>`;
            
            report += `<div class="ai-report-section">`;
            report += `<div class="report-header">[KINETIC_MECHANISM]</div>`;
            report += `<p><strong>Primary Function:</strong> ${escapeHtml(c.primaryUses || 'N/A')}<br><br>${escapeHtml(c.mechanism || 'N/A')}</p>`;
            report += `</div>`;
            
            report += `<div class="ai-report-section">`;
            report += `<div class="report-header">[PHYSIOLOGICAL_RISKS]</div>`;
            report += `<p style="color:var(--red)">${escapeHtml(c.risks || 'Standard clinical precautions apply.')}</p>`;
            report += `</div>`;
            
            report += `<div class="ai-report-section">`;
            report += `<div class="report-header">[DOSAGE_METRICS]</div>`;
            report += `<p><strong>Clinical Baseline:</strong> ${escapeHtml(c.dosage || 'N/A')}<br><strong>Performance Observed:</strong> ${expRange}</p>`;
            report += `</div>`;
            
            report += `<div class="ai-suggestion">Analysis complete. Use OPEN_PROFILE below to inspect 3D modeling and impact telemetry.</div>`;
            return report;
        }

        // Intent: Risks
        if (query.match(/side effect|risk|danger|safe|bad|harm|toxic/)) {
            return `${msgHeader}Analysis of <strong>${escapeHtml(c.name)}</strong> reveals the following physiological risks:<br><br><span style="color:var(--red)">${escapeHtml(c.risks || 'No specific adverse profile indexed.')}</span>`;
        }
        
        // Intent: Dosage
        if (query.match(/dose|dosage|how much|take|mg|range|amount/)) {
            return `${msgHeader}The clinical prescribed dosage for <strong>${escapeHtml(c.name)}</strong> is: ${escapeHtml(c.dosage || 'N/A')}. <br><br><span style="color:var(--muted)">Observed research range: ${expRange}.</span>`;
        }
        
        // Intent: Mechanism
        if (query.match(/work|mechanism|how does|science|action/)) {
            return `${msgHeader}<strong>Mechanism of Action for ${escapeHtml(c.name)}:</strong> ${escapeHtml(c.mechanism || 'Mechanism not indexed.')}`;
        }

        // Catch-all for drug identification
        return `${msgHeader}<strong>${escapeHtml(c.name)}</strong> (${escapeHtml(c.type || 'Compound')}) is primarily used for: ${escapeHtml(c.primaryUses || 'N/A')}. <br><br>${escapeHtml(c.overview || '')}`;
    }

    // Step 2: General queries
    if (query.match(/hello|hi|greetings|system/)) return "Greetings. I am the Eclipse Biotech internal assistant. How can I assist your research today?";
    if (query.match(/who represent|who are you|what are you/)) return "I am a simulated clinical AI (v3.0) embedded within the Eclipse Biotech databanks. I utilizing enhanced 'Cortex' modules for contextual reasoning.";
    if (query.match(/cycle|stack|recommend/)) return "I am restricted from providing performance-enhancing recommendations or stacking protocols. I can only provide explicitly documented clinical data and physiological risk assessments.";
    
    // Step 3: Failure
    const suggestions = ["Trenbolone", "Testosterone", "Anavar", "Clenbuterol", "HGH"];
    return `I could not identify a specific compound in your query. <br><br><span style="color:var(--muted)">TARGET_IDENTIFICATION_FAILED. Please specify a substance (e.g., "${suggestions[Math.floor(Math.random()*suggestions.length)]}").</span>`;
}

window.scrollToSection = function(id) {
    const el = document.getElementById(id);
    if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
};

function getItemField(item, field) {
    if (!item) return '';
    return item[`${field}_${currentLang}`]
        || (window.DRUG_I18N && window.DRUG_I18N[item.id] && window.DRUG_I18N[item.id][currentLang] && window.DRUG_I18N[item.id][currentLang][field])
        || item[field]
        || '';
}

window.openCompareWith = function(id) {
    window._comparePresetA = id;
    loadCompareView();
};

window.addToStackAndOpen = function(id) {
    const item = WIKI_DATA.find(x => x.id === id);
    if (!item) return;
    if (!customStack.some(s => s.id === id)) {
        customStack.push({
            id: item.id,
            name: item.name,
            type: item.type,
            dosage: getDefaultCompoundDose(item),
            weeks: 12,
            freq: getDefaultCompoundFreq(item)
        });
    }
    loadCoachView();
    switchCoachMode('manual');
    showNotify(`${item.name} added to Protocol Laboratory.`, 'success');
};

// Load Article into Main Mount
window.loadArticle = function(id) {
    window.cleanupHologram();
    if (window._homeCarouselTimer) {
        clearInterval(window._homeCarouselTimer);
        window._homeCarouselTimer = null;
    }
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    const item = WIKI_DATA.find(x => x.id === id);
    if (!item) return;

    // Record recently viewed history
    try {
        let hist = safeJsonParse(localStorage.getItem('eclipse_history'), []);
        hist = [id, ...hist.filter(x => x !== id)].slice(0, 10);
        localStorage.setItem('eclipse_history', JSON.stringify(hist));
    } catch(e) {}

    window.currentDrug = item;
    window.currentActiveItem = id;

    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.remove('active');
        if(el.dataset.id === id) el.classList.add('active');
    });

    const catDisplay = CATEGORIES[item.category]?.name || item.category || 'INDEX';
    document.getElementById('current-category').innerText = catDisplay.toUpperCase();

    const mount = document.getElementById('article-mount');
    mount.innerHTML = '';

    const benefitsText = getItemField(item, 'benefits');
    const risksText = getItemField(item, 'risks');
    const cycleText = getItemField(item, 'cycleExamples');
    const overviewText = getItemField(item, 'overview');
    const mechanismText = getItemField(item, 'mechanism');
    const synthesisText = getItemField(item, 'synthesis');
    const aestheticText = getItemField(item, 'aestheticProfile');
    const targetsText = getItemField(item, 'physiologicalTargets');
    const sensoryText = getItemField(item, 'sensoryImpact');
    const primaryUsesText = getItemField(item, 'primaryUses');
    const dosageText = getItemField(item, 'dosage');
    const displayName = getItemField(item, 'name') || item.name;

    const prosConsHTML = (benefitsText || risksText) ? `
        <div id="sec-proscons" class="pros-cons-grid">
            <div class="pro-con-box pro">
                <div class="box-header">+ ${currentLang === 'en' ? 'OBSERVED BENEFITS' : getT('status_safe').toUpperCase() + ' / ' + getT('dosage_clinical').toUpperCase()}</div>
                <div class="box-content">${benefitsText || getT('not_applicable')}</div>
            </div>
            <div class="pro-con-box con">
                <div class="box-header">- ${getT('risks').toUpperCase()}</div>
                <div class="box-content">${risksText || getT('not_applicable')}</div>
            </div>
        </div>
    ` : '';

    const cycleHTML = cycleText ? `
        <section id="sec-cycles" class="cycle-archetypes">
            <h2>${getT('dosage_experimental')}</h2>
            <div class="disclaimer">${getT('experimental_warning')}</div>
            <p>${cycleText}</p>
        </section>
    ` : '';

    // Smart Hologram Asset Type selection across all 19 categories
    let holoType = 'molecule';
    const typeLower = (item.type || '').toLowerCase();
    const folderLower = (item.folder || '').toLowerCase();
    const dosageLower = (item.dosage || '').toLowerCase();
    if (typeLower.includes('oral') || folderLower.includes('oral') || dosageLower.includes('tablet') || dosageLower.includes('capsule') || item.id === 'oxandrolone' || item.id === 'stanozolol') {
        holoType = 'pill';
    }
    if (item.category === 'peptides' || item.category === 'longevity' || folderLower.includes('growth')) {
        holoType = 'dna';
    }
    if (typeLower.includes('injectable') || folderLower.includes('injectable') || item.category === 'ancillaries' || folderLower.includes('sourcing') || item.id.includes('enanthate') || item.id.includes('cypionate') || item.id.includes('propionate') || item.id.includes('decanoate') || item.id.includes('acetate')) {
        holoType = 'vial';
    }

    const showReconBtn = holoType === 'dna' || holoType === 'vial' || item.category === 'peptides';

    const hologramHTML = `
        <div class="hologram-viewport">
            <div id="hologram-canvas-container"></div>
            <div class="hologram-grid-floor"></div>
            <div class="hologram-data-stream">
                ${getT('id_header')}: ${escapeHtml(item.id.toUpperCase())}<br>
                GEO_TYPE: <span id="holo-mesh-label">${holoType.toUpperCase()}</span>_HD<br>
                AUTH: BIOTECH_ADMIN<br>
                STATUS: ${escapeHtml((item.status || 'active').toUpperCase())}
            </div>
            <div class="holo-mode-pills">
                <button class="holo-mode-btn ${holoType==='molecule'?'active':''}" onclick="event.stopPropagation(); initHologram('molecule')" title="Steroid / Molecular Structure">MOL</button>
                <button class="holo-mode-btn ${holoType==='pill'?'active':''}" onclick="event.stopPropagation(); initHologram('pill')" title="Oral Nanotech Capsule">CAPSULE</button>
                <button class="holo-mode-btn ${holoType==='vial'?'active':''}" onclick="event.stopPropagation(); initHologram('vial')" title="Injectable Glass Ampoule">VIAL</button>
                <button class="holo-mode-btn ${holoType==='dna'?'active':''}" onclick="event.stopPropagation(); initHologram('dna')" title="Peptide Double Helix">DNA</button>
            </div>
            <div class="holo-ctrl-hint"><i class="fas fa-arrows-alt"></i> 3D DRAG • ZOOM</div>
            <div class="holo-util-btns">
                <button class="holo-reset-btn ${window.holoAutoRotate !== false ? 'active-util' : ''}" id="holo-spin-btn" onclick="event.stopPropagation(); window.toggleHoloSpin()" title="Toggle Auto-Rotate"><i class="fas fa-sync-alt"></i></button>
                <button class="holo-reset-btn ${window.holoWireframe ? 'active-util' : ''}" id="holo-wire-btn" onclick="event.stopPropagation(); window.toggleHoloWireframe()" title="Toggle X-Ray Wireframe"><i class="fas fa-project-diagram"></i></button>
                <button class="holo-reset-btn" onclick="event.stopPropagation(); window.resetHoloOrientation()" title="Reset 3D View"><i class="fas fa-compress-arrows-alt"></i></button>
            </div>
            <div class="hologram-scanline"></div>
            <div class="hologram-laser"></div>
            <div class="hologram-flare"></div>
        </div>
    `;

    const HTML = `
        <article class="wiki-article">
            <header class="article-header">
                <div class="header-main">
                    <h1>${escapeHtml(displayName)}</h1>
                    <div class="header-actions">
                        ${getBookmarkStarHtml(item.id)}
                        <button class="cyber-btn wiki-action-sm" onclick="window.addToStackAndOpen('${escapeHtml(item.id)}')" title="Add to Cycle Protocol Lab">
                            <i class="fas fa-plus"></i> STACK
                        </button>
                        <button class="cyber-btn wiki-action-sm" onclick="window.openCompareWith('${escapeHtml(item.id)}')" title="Compare in Matrix">
                            <i class="fas fa-balance-scale"></i> VS
                        </button>
                        ${showReconBtn ? `<button class="cyber-btn wiki-action-sm" onclick="loadReconView('${escapeHtml(item.id)}')" title="Reconstitution & Syringe Calculator"><i class="fas fa-syringe"></i> RECON</button>` : ''}
                        <button class="cyber-btn wiki-ai-consult" data-compound="${escapeHtml(displayName)}" onclick="triggerAIExplain(this.dataset.compound)">
                            <i class="fas fa-brain"></i> ${getT('ask_ai') || 'ASK_ECLIPSE'}
                        </button>
                    </div>
                </div>
                <div class="badges">
                    <span class="badge cat">${getT((item.type || '').toLowerCase()) || escapeHtml(item.type)}</span>
                    <span class="badge" style="${item.status === 'discontinued' ? 'color: var(--red); border-color: var(--red)' : ''}">${getT((item.status || '').toLowerCase()) || escapeHtml((item.status || 'ACTIVE').toUpperCase())}</span>
                    ${item.esters ? `<span class="badge" style="border-color: var(--accent2); color: var(--accent2)">${escapeHtml(String(item[`esters_${currentLang}`] || item.esters).replace(/[\(\)]/g, ''))}</span>` : ''}
                </div>
                ${item.aka ? `<div class="aka-row"><i class="fas fa-tags"></i> AKA: <span class="aka-names">${escapeHtml(item.aka)}</span></div>` : ''}
                <div class="article-quick-nav">
                    <button class="quick-nav-pill" onclick="window.scrollToSection('sec-overview')"><i class="fas fa-file-alt"></i> ${getT('overview').toUpperCase()}</button>
                    <button class="quick-nav-pill" onclick="window.scrollToSection('sec-mechanism')"><i class="fas fa-cogs"></i> ${getT('mechanism').toUpperCase()}</button>
                    ${(benefitsText || risksText) ? `<button class="quick-nav-pill" onclick="window.scrollToSection('sec-proscons')"><i class="fas fa-shield-alt"></i> ${currentLang === 'en' ? 'BENEFITS & RISKS' : (getT('status_safe') + ' / ' + getT('risks')).toUpperCase()}</button>` : ''}
                    ${cycleText ? `<button class="quick-nav-pill" onclick="window.scrollToSection('sec-cycles')"><i class="fas fa-dna"></i> ${getT('dosage_experimental').toUpperCase()}</button>` : ''}
                    <button class="quick-nav-pill" onclick="window.scrollToSection('sec-clinical')"><i class="fas fa-notes-medical"></i> ${getT('clinical_profile').toUpperCase()}</button>
                </div>
            </header>

            <div class="wiki-grid">
                <div class="wiki-main-col">
                    ${hologramHTML}
                    <section id="sec-overview" style="margin-top: 30px;">
                        <h2>${getT('overview')}</h2>
                        <p>${overviewText}</p>
                    </section>
                    
                    <section id="sec-mechanism">
                        <h2>${getT('mechanism')}</h2>
                        <p>${mechanismText}</p>
                    </section>

                    ${synthesisText ? `
                    <section>
                        <h2>${getT('synthesis')}</h2>
                        <p>${synthesisText}</p>
                    </section>
                    ` : ''}

                    ${aestheticText ? `
                    <section class="aesthetic-section">
                        <h2><i class="fas fa-eye"></i> ${getT('aesthetic_profile')}</h2>
                        <div class="aesthetic-card">
                            <p>${aestheticText}</p>
                        </div>
                    </section>
                    ` : ''}

                    ${targetsText ? `
                    <section class="targets-section">
                        <h2><i class="fas fa-bullseye"></i> ${getT('physiological_targets')}</h2>
                        <div class="targets-card">
                            <p>${targetsText}</p>
                        </div>
                    </section>
                    ` : ''}

                    ${sensoryText ? `
                    <section class="sensory-section">
                        <h2><i class="fas fa-brain"></i> ${getT('sensory_impact')}</h2>
                        <div class="sensory-card">
                            <p>${sensoryText}</p>
                        </div>
                    </section>
                    ` : ''}

                    ${prosConsHTML}
                    ${cycleHTML}
                </div>

                <aside class="wiki-side-col">
                    <div id="sec-clinical" class="data-panel">
                        <div class="data-panel-header">${getT('clinical_profile')} / ${getT('id_header')}</div>
                        
                        <div class="data-box">
                            <div class="data-box-label">${getT('primary_uses')}</div>
                            <div class="data-box-value">${primaryUsesText}</div>
                        </div>

                        <div class="data-box" style="border-left: 3px solid var(--accent); background: rgba(0,240,255,0.05)">
                            <div class="data-box-label" style="color: var(--accent)">${getT('dosage_clinical')}</div>
                            <div class="data-box-value">${dosageText}</div>
                        </div>

                        <div class="data-panel-header" style="background: rgba(181, 255, 77, 0.05); border-top: 1px solid var(--border); color: var(--accent2)">${getT('dosage_experimental').toUpperCase()}</div>
                        <div class="data-box" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; border-bottom: 1px solid var(--border2);">
                            <div>
                                <div class="data-box-label">${getT('exp_beginner')}</div>
                                <div class="data-box-value" style="color: var(--accent2)">
                                    ${(() => {
                                        const exp = item[`experimental_${currentLang}`] || item.experimental;
                                        if (!exp || !exp.b || exp.b === 'N/A') return getT('not_applicable');
                                        return exp.b;
                                    })()}
                                </div>
                            </div>
                            <div>
                                <div class="data-box-label">${getT('exp_advanced')}</div>
                                <div class="data-box-value" style="color: var(--accent2)">
                                    ${(() => {
                                        const exp = item[`experimental_${currentLang}`] || item.experimental;
                                        if (!exp || !exp.a || exp.a === 'N/A') return getT('not_applicable');
                                        return exp.a;
                                    })()}
                                </div>
                            </div>
                        </div>
                        <div style="padding: 10px 20px; font-size: 9px; color: var(--muted); font-family: var(--font-m); line-height: 1.4;">
                            ${getT('experimental_warning')}
                        </div>
                    </div>

                    <div class="heat-map-panel" id="heat-map-panel">
                        <div class="impact-data">
                            <div class="heat-map-header">${getT('impact_analysis')}</div>
                            <div id="impact-zones-list"></div>
                        </div>
                    </div>
                </aside>
            </div>
        </article>
    `;
    
    mount.innerHTML = HTML;
    mount.scrollTo(0, 0);

    // Initialize 3D Mesh
    setTimeout(() => {
        initHologram(holoType);
        updateHeatMap(item);
    }, 60);

    // Sync Google Translate after DOM is settled
    setTimeout(() => {
        if (typeof syncPageTranslation === 'function') syncPageTranslation();
    }, 300);
};

// Search Listener is handled inside DOMContentLoaded block above - removed duplicate

// -------------------------
// Initialization
// -------------------------

let customStack = [];

function getCompoundHalfLifeDays(c) {
    if (!c) return 3;
    const esters = (Array.isArray(c.esters) ? c.esters.join(' ') : c.esters || '').toLowerCase();
    const id = (c.id || '').toLowerCase();
    if (c.type === 'Oral' || c.folder?.includes('Oral') || id === 'oxandrolone' || id === 'stanozolol') return 0.4;
    if (esters.includes('undecanoate') || id.includes('undecanoate') || id.includes('boldenone')) return 15;
    if (esters.includes('decanoate') || id.includes('decanoate')) return 15;
    if (esters.includes('enanthate') || id.includes('enanthate')) return 6.5;
    if (esters.includes('cypionate') || id.includes('cypionate')) return 7.5;
    if (esters.includes('phenylpropionate') || id.includes('npp')) return 3.2;
    if (esters.includes('propionate') || id.includes('propionate')) return 2.0;
    if (esters.includes('acetate') || id.includes('acetate')) return 1.2;
    if (c.category === 'peptides') return 0.5;
    return 1.5;
}

function getDefaultCompoundDose(c) {
    if (!c) return 250;
    if (c.type === 'AI' || c.id === 'arimidex' || c.id === 'letrozole') return 3.5;
    if (c.id === 'aromasin') return 50;
    if (c.category === 'peptides') return 5;
    if (c.type === 'Oral' || c.folder?.includes('Oral')) return 210;
    if (c.type === 'SARMs' || c.category === 'sarms') return 70;
    if (c.id.includes('trenbolone')) return 200;
    return 300;
}

function getDefaultCompoundFreq(c) {
    if (!c) return 3.5;
    const hl = getCompoundHalfLifeDays(c);
    if (hl <= 0.7) return 1;      // ED
    if (hl <= 2.5) return 2;      // EOD
    if (hl <= 8) return 3.5;      // E3.5D
    return 3.5;
}

// Load Cycle Coach View
function loadCoachView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('mbn-cycle');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('coach-nav-btn')) document.getElementById('coach-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "AI CYCLE ARCHITECT";

    const mount = document.getElementById('article-mount');
    const guestStrip = !currentUser ? `
        <div class="guest-notice-strip">
            <span><i class="fas fa-user-secret"></i> GUEST_SANDBOX_MODE // Protocols save to local browser vault</span>
            <button onclick="document.getElementById('bioIdBtn').click()" class="mini-auth-btn">SIGN IN BIO-ID</button>
        </div>` : '';

    mount.innerHTML = `
        <div class="cycle-generator-view">
            ${guestStrip}
            <div class="coach-tabs">
                <button class="coach-tab active" id="tab-ai" onclick="switchCoachMode('ai')">AI_ARCHITECT</button>
                <button class="coach-tab" id="tab-manual" onclick="switchCoachMode('manual')">MANUAL_LABORATORY (${customStack.length})</button>
            </div>

            <div id="ai-mode-container">
                <h1><i class="fas fa-robot"></i> Eclipse Cycle Architect</h1>
                <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 25px; line-height: 1.6;">Enter biological parameters. The Cortex AI will architect a physiologically calculated protocol.</p>
                
                <div class="generator-form">
                    <div class="form-group">
                        <label>Age</label>
                        <input type="number" id="gen-age" placeholder="25" min="18">
                    </div>
                    <div class="form-group">
                        <label>Weight (lbs)</label>
                        <input type="number" id="gen-weight" placeholder="185">
                    </div>
                    <div class="form-group">
                        <label>Bodyfat %</label>
                        <input type="number" id="gen-bf" placeholder="15">
                    </div>
                    <div class="form-group">
                        <label>Experience</label>
                        <select id="gen-exp">
                            <option value="virgin">First Cycle</option>
                            <option value="intermediate">Intermediate</option>
                            <option value="advanced">Advanced</option>
                        </select>
                    </div>
                    <div class="form-group" style="grid-column: 1 / -1;">
                        <label>Primary Goal</label>
                        <select id="gen-goal">
                            <option value="bulk">Maximum Hypertrophy</option>
                            <option value="cut">Fat Loss / Conditioning</option>
                            <option value="recomp">Recomposition</option>
                        </select>
                    </div>
                    <button id="generate-btn" class="cyber-btn" style="grid-column: 1 / -1; border-color: var(--accent2); color: var(--accent2); margin-top:10px;">GENERATE_PROTOCOL</button>
                    <div style="display: flex; gap: 10px; grid-column: 1 / -1;">
                        <button id="download-protocol-btn" class="cyber-btn" style="flex: 1; border-color: var(--muted); color: var(--muted); margin-top:5px; display: none;" onclick="downloadProtocol()">EXPORT_TXT</button>
                        <button id="save-protocol-btn" class="cyber-btn" style="flex: 1; border-color: var(--accent); color: var(--accent); margin-top:5px; display: none;" onclick="saveProtocolToVault()">SAVE_TO_VAULT</button>
                    </div>
                </div>
                <div id="cycle-result" class="cycle-result"></div>
            </div>

            <div id="manual-mode-container" style="display: none;">
                <h1><i class="fas fa-flask"></i> Custom Protocol Laboratory</h1>
                <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 25px;">Build custom multi-compound cycles with real-time ester pharmacokinetics, peak/trough swing analysis, and hepatotoxicity checks.</p>
                
                <div class="manual-lab-grid">
                    <div class="lab-workspace">
                        <div class="lab-header-row">
                            <div class="lab-header">ACTIVE_PROTOCOL_STACK</div>
                            <div class="lab-header-actions">
                                <button class="cyber-btn tiny" onclick="window.saveCustomStackToVault()" style="margin:0; padding:4px 10px; font-size:10px; border-color:var(--accent); color:var(--accent);"><i class="fas fa-save"></i> SAVE_STACK</button>
                                <button class="cyber-btn tiny muted-btn" onclick="window.clearCustomStack()" style="margin:0; padding:4px 10px; font-size:10px;"><i class="fas fa-trash"></i> CLEAR</button>
                            </div>
                        </div>
                        
                        <div class="lab-dashboard" id="lab-dashboard" style="display:none;">
                            <div class="lab-dash-metrics">
                                <div class="dash-metric">
                                    <div class="dm-label">TOTAL WEEKLY LOAD</div>
                                    <div class="dm-val" id="dash-total-mg" style="color:var(--accent);">0mg</div>
                                </div>
                                <div class="dash-metric">
                                    <div class="dm-label">HEPATIC STRAIN</div>
                                    <div class="dm-val" id="dash-hepatic">LOW</div>
                                </div>
                                <div class="dash-metric">
                                    <div class="dm-label">ESTROGENIC LOAD</div>
                                    <div class="dm-val" id="dash-estro">LOW</div>
                                </div>
                            </div>
                            <div class="lab-dash-pct" id="dash-pct-block"></div>
                        </div>

                        <div id="custom-stack-display" class="custom-stack-display">
                            <div class="empty-lab-msg">Laboratory tray is empty. Add substances from the databank panel.</div>
                        </div>
                        <div id="stack-analysis" class="stack-analysis-panel" style="display:none;"></div>
                        <div class="pk-chart-container" id="pk-chart-container" style="display:none;">
                            <div class="pk-header-row">
                                <div class="pk-chart-title"><i class="fas fa-chart-area"></i> PHARMACOKINETICS SIMULATOR (6HR RESOLUTION)</div>
                                <div class="pk-metrics-strip" id="pk-metrics-strip"></div>
                            </div>
                            <div style="position: relative; height: 260px; width: 100%;">
                                <canvas id="pkChart"></canvas>
                            </div>
                        </div>
                    </div>
                    
                    <aside class="lab-picker">
                        <div class="lab-header">SUBSTANCE_DATABANK</div>
                        <div class="lab-search">
                            <input type="text" id="lab-search-input" placeholder="Search compounds..." oninput="filterLabPicker()">
                        </div>
                        <div id="lab-picker-list" class="lab-picker-list"></div>
                    </aside>
                </div>
            </div>
        </div>
    `;

    document.getElementById('generate-btn').addEventListener('click', generateCycle);
    renderLabPicker();
}

window.switchCoachMode = function(mode) {
    const aiCont = document.getElementById('ai-mode-container');
    const manualCont = document.getElementById('manual-mode-container');
    const tabAi = document.getElementById('tab-ai');
    const tabManual = document.getElementById('tab-manual');
    if (!aiCont || !manualCont) return;

    if (mode === 'ai') {
        aiCont.style.display = 'block';
        manualCont.style.display = 'none';
        tabAi.classList.add('active');
        tabManual.classList.remove('active');
    } else {
        aiCont.style.display = 'none';
        manualCont.style.display = 'block';
        tabAi.classList.remove('active');
        tabManual.classList.add('active');
        renderCustomStack();
    }
};

window.renderLabPicker = function() {
    const picker = document.getElementById('lab-picker-list');
    if (!picker) return;
    
    picker.innerHTML = WIKI_DATA.map(compound => `
        <div class="lab-picker-item" onclick="addCompoundToStack('${compound.id}')">
            <div class="picker-item-info">
                <span class="picker-name">${escapeHtml(compound.name)}</span>
                <span class="picker-cat">${escapeHtml(compound.type || 'Compound')}</span>
            </div>
            <div class="picker-add">+</div>
        </div>
    `).join('');
};

window.filterLabPicker = function() {
    const query = (document.getElementById('lab-search-input')?.value || '').toLowerCase();
    const items = document.querySelectorAll('.lab-picker-item');
    items.forEach(item => {
        const text = item.querySelector('.picker-name').innerText.toLowerCase();
        item.style.display = text.includes(query) ? 'flex' : 'none';
    });
};

window.addCompoundToStack = function(id) {
    const compound = WIKI_DATA.find(c => c.id === id);
    if (!compound) return;
    if (customStack.find(s => s.id === id)) {
        showNotify(`${compound.name} is already in your stack.`, 2000);
        return;
    }

    customStack.push({
        id: compound.id,
        name: compound.name,
        type: compound.type,
        dosage: getDefaultCompoundDose(compound),
        weeks: 12,
        freq: getDefaultCompoundFreq(compound)
    });

    const tabManual = document.getElementById('tab-manual');
    if (tabManual) tabManual.innerText = `MANUAL_LABORATORY (${customStack.length})`;
    renderCustomStack();
};

window.removeCompoundFromStack = function(id) {
    customStack = customStack.filter(s => s.id !== id);
    const tabManual = document.getElementById('tab-manual');
    if (tabManual) tabManual.innerText = `MANUAL_LABORATORY (${customStack.length})`;
    renderCustomStack();
};

window.clearCustomStack = function() {
    customStack = [];
    const tabManual = document.getElementById('tab-manual');
    if (tabManual) tabManual.innerText = `MANUAL_LABORATORY (0)`;
    renderCustomStack();
};

window.updateStackDosage = function(id, val) {
    const item = customStack.find(s => s.id === id);
    if (item) item.dosage = Math.max(0, parseFloat(val) || 0);
    validateCustomStack();
};

window.updateStackWeeks = function(id, val) {
    const item = customStack.find(s => s.id === id);
    if (item) item.weeks = Math.max(1, Math.min(52, parseFloat(val) || 1));
    validateCustomStack();
};

window.updateStackFreq = function(id, val) {
    const item = customStack.find(s => s.id === id);
    if (item) item.freq = parseFloat(val) || 3.5;
    validateCustomStack();
};

window.renderCustomStack = function() {
    const display = document.getElementById('custom-stack-display');
    if (!display) return;

    if (customStack.length === 0) {
        display.innerHTML = `<div class="empty-lab-msg">Laboratory tray is empty. Add substances from the databank panel.</div>`;
        const dash = document.getElementById('lab-dashboard');
        const analysis = document.getElementById('stack-analysis');
        const pk = document.getElementById('pk-chart-container');
        if (dash) dash.style.display = 'none';
        if (analysis) analysis.style.display = 'none';
        if (pk) pk.style.display = 'none';
        if (pkChartInstance) { pkChartInstance.destroy(); pkChartInstance = null; }
        return;
    }

    display.innerHTML = customStack.map(item => `
        <div class="stack-card">
            <div class="stack-card-info">
                <div class="stack-card-name">${escapeHtml(item.name)}</div>
                <div class="stack-card-type">${escapeHtml(item.type || 'Compound')}</div>
            </div>
            <div class="stack-card-ctrls">
                <div class="ctrl-group">
                    <label>MG/WK</label>
                    <input type="number" step="any" min="0" value="${item.dosage}" onchange="updateStackDosage('${item.id}', this.value)">
                </div>
                <div class="ctrl-group">
                    <label>WEEKS</label>
                    <input type="number" min="1" max="52" value="${item.weeks}" onchange="updateStackWeeks('${item.id}', this.value)">
                </div>
                <div class="ctrl-group">
                    <label>FREQ</label>
                    <select onchange="updateStackFreq('${item.id}', this.value)">
                        <option value="1" ${Number(item.freq)===1?'selected':''}>ED (1d)</option>
                        <option value="2" ${Number(item.freq)===2?'selected':''}>EOD (2d)</option>
                        <option value="3.5" ${Number(item.freq)===3.5?'selected':''}>E3.5D</option>
                        <option value="7" ${Number(item.freq)===7?'selected':''}>WK (7d)</option>
                    </select>
                </div>
                <button class="remove-stack-btn" onclick="removeCompoundFromStack('${item.id}')">&times;</button>
            </div>
        </div>
    `).join('');

    validateCustomStack();
};

window.validateCustomStack = function() {
    const dash = document.getElementById('lab-dashboard');
    if (dash) dash.style.display = customStack.length > 0 ? 'block' : 'none';

    const analysis = document.getElementById('stack-analysis');
    if (!analysis) return;

    if (customStack.length === 0) {
        analysis.style.display = 'none';
        return;
    }

    analysis.style.display = 'block';
    analysis.innerHTML = `<div class="analysis-header"><i class="fas fa-brain"></i> CORTEX_NEURAL_LOGGING</div>`;

    const warnings = [];
    let totalMg = 0;
    let maxEsterDays = 0;
    let isSuppressive = false;
    let hepaticScore = 0;
    let estroScore = 0;

    const ids = customStack.map(s => s.id);
    const compounds = customStack.map(s => WIKI_DATA.find(c => c.id === s.id)).filter(Boolean);

    customStack.forEach(s => {
        const c = WIKI_DATA.find(x => x.id === s.id);
        const dose = parseFloat(s.dosage) || 0;
        totalMg += dose;

        const days = getCompoundHalfLifeDays(c);
        if (days > maxEsterDays) maxEsterDays = days;

        if (c?.type === 'AAS' || c?.type === 'SARMs' || c?.category === 'anabolic' || c?.category === 'sarms') isSuppressive = true;
        if (c?.type === 'Oral' || c?.folder?.includes('Oral')) hepaticScore += dose;

        if (s.id.includes('testosterone') || s.id === 'sustanon' || s.id === 'methandrostenolone' || s.id === 'trestolone') {
            estroScore += dose;
        }
        if (s.id === 'arimidex' || s.id === 'aromasin' || s.id === 'letrozole') {
            estroScore -= (dose * 100);
        }
    });

    const elTotal = document.getElementById('dash-total-mg');
    const elHepatic = document.getElementById('dash-hepatic');
    const elEstro = document.getElementById('dash-estro');
    const elPct = document.getElementById('dash-pct-block');

    if (elTotal) elTotal.innerText = `${totalMg.toFixed(totalMg % 1 ? 1 : 0)}mg/wk`;

    if (elHepatic) {
        if (hepaticScore > 350) { elHepatic.innerText = 'CRITICAL'; elHepatic.style.color = 'var(--red)'; }
        else if (hepaticScore > 150) { elHepatic.innerText = 'HIGH'; elHepatic.style.color = '#ffaa00'; }
        else if (hepaticScore > 0) { elHepatic.innerText = 'ELEVATED'; elHepatic.style.color = 'var(--accent)'; }
        else { elHepatic.innerText = 'LOW'; elHepatic.style.color = '#39e58c'; }
    }

    if (elEstro) {
        if (estroScore > 800) { elEstro.innerText = 'HIGH'; elEstro.style.color = 'var(--red)'; }
        else if (estroScore > 400) { elEstro.innerText = 'MODERATE'; elEstro.style.color = '#ffaa00'; }
        else if (estroScore > 0) { elEstro.innerText = 'LOW'; elEstro.style.color = 'var(--accent)'; }
        else { elEstro.innerText = isSuppressive ? 'LOW / NONE' : 'NOMINAL'; elEstro.style.color = '#39e58c'; }
    }

    if (elPct) {
        if (!isSuppressive) {
            elPct.innerHTML = `<div class="pct-title"><i class="fas fa-shield-alt"></i> PCT RECOMMENDATION</div><div class="pct-desc">No HPTA-suppressive compounds detected. PCT is not required.</div>`;
        } else {
            let clearanceWait = Math.max(3, Math.ceil(maxEsterDays * 4.5));
            let nolvaDose = totalMg > 1000 ? '40mg/day for 2 weeks, then 20mg/day for 2 weeks' : '20mg/day for 4 weeks';
            let clomidDose = totalMg > 1000 ? '50mg/day for 4 weeks' : '25mg/day for 4 weeks';
            
            elPct.innerHTML = `
                <div class="pct-title"><i class="fas fa-prescription-bottle-alt"></i> DYNAMIC PCT PROTOCOL</div>
                <div class="pct-desc">
                    <div style="margin-bottom:6px;"><strong>Clearance Phase:</strong> Wait <span style="color:var(--accent); font-family:var(--font-d);">${clearanceWait} days</span> after last dose (~95% clearance at 4.5 half-lives).</div>
                    <div><strong>SERM Protocol:</strong> Nolvadex at ${nolvaDose} OR Enclomiphene at ${clomidDose}.</div>
                </div>
            `;
        }
    }

    const orals = compounds.filter(c => c.folder?.includes('Oral') || c.type === 'Oral');
    if (orals.length > 1) {
        warnings.push({
            type: 'critical',
            msg: `DUAL_ORAL_TOXICITY: Multiple alkylated substances detected (${orals.map(o => o.name).join(' + ')}). Combined hepatic strain exceeds safety thresholds. TUDCA/NAC protocols mandatory.`
        });
    }

    const nors = compounds.filter(c => c.id.includes('trenbolone') || c.id.includes('nandrolone'));
    if (nors.length > 1) {
        warnings.push({
            type: 'elevated',
            msg: `PROGESTIN_COLLISION: Multiple 19-nor derivatives detected. Prolactin elevation risk compounds. Monitor P-5-P / prolactin markers closely.`
        });
    }

    const dhts = compounds.filter(c => c.folder?.includes('DHT') || ['stanozolol', 'oxandrolone', 'drostanolone', 'primobolan'].includes(c.id));
    if (dhts.length >= 2) {
        warnings.push({
            type: 'neutral',
            msg: `DHT_DOMINANCE: High cumulative DHT derivative load. Monitor HDL/LDL cholesterol and androgenic stress.`
        });
    }

    const testFound = ids.some(id => id.includes('testosterone') || id === 'sustanon');
    if (!testFound && isSuppressive) {
        warnings.push({
            type: 'critical',
            msg: `ENDOCRINE_VOID: No Testosterone base detected. HPTA suppression without aromatizable substrate leads to crashed estradiol and severe lethargy.`
        });
    }

    if (warnings.length === 0) {
        analysis.innerHTML += `<div class="hazard-card status-therapeutic">PROTOCOL_OPTIMAL: No conflicting pharmacological interactions detected within current synthesis parameters.</div>`;
    } else {
        warnings.forEach(w => {
            analysis.innerHTML += `<div class="hazard-card status-${w.type}">${w.msg}</div>`;
        });
    }

    if (window.updatePKChart) window.updatePKChart();
};

let pkChartInstance = null;

window.updatePKChart = function() {
    const container = document.getElementById('pk-chart-container');
    const ctxEl = document.getElementById('pkChart');
    if (!container || !ctxEl) return;

    if (customStack.length === 0) {
        container.style.display = 'none';
        return;
    }
    container.style.display = 'block';

    // Simulate at 0.25-day (6-hour) steps over 16 weeks (sampled daily for clean plotting)
    const maxWeeks = Math.max(16, ...customStack.map(s => (parseFloat(s.weeks) || 12) + 4));
    const daysTotal = Math.min(24, maxWeeks) * 7;
    const stepDays = 0.25;
    const datasets = [];
    const themeColors = ['#00f0ff', '#ff3a5c', '#b5ff4d', '#ffaa00', '#bf00ff', '#38bdf8'];
    const totalActiveDaily = new Array(daysTotal + 1).fill(0);

    customStack.forEach((s, idx) => {
        const c = WIKI_DATA.find(x => x.id === s.id);
        const doseMg = parseFloat(s.dosage) || 0;
        const weeks = parseFloat(s.weeks) || 12;
        const stopDay = weeks * 7;
        const halfLife = getCompoundHalfLifeDays(c);
        const pinFreq = parseFloat(s.freq) || getDefaultCompoundFreq(c);

        const dosePerPin = doseMg / (7 / pinFreq);
        const k = Math.LN2 / halfLife;
        const dataPoints = [];

        let depot = 0;
        let active = 0;
        // Absorption rate constant (depot -> active) ~ 2.5x faster than half-life decay for realistic ester release rise
        const ka = Math.LN2 / Math.max(0.25, halfLife * 0.25);
        let nextPinDay = 0;

        for (let t = 0; t <= daysTotal + 0.001; t += stepDays) {
            if (t < stopDay - 0.001 && t >= nextPinDay - 0.001) {
                depot += dosePerPin;
                nextPinDay += pinFreq;
            }
            // Two-compartment approximation for smooth absorption rise & exponential clearance
            const absorbed = depot * (1 - Math.exp(-ka * stepDays));
            depot -= absorbed;
            active = active * Math.exp(-k * stepDays) + absorbed;

            if (Math.abs(t - Math.round(t)) < 0.001) {
                const dayIdx = Math.round(t);
                if (dayIdx <= daysTotal) {
                    const rounded = Math.round(active * 10) / 10;
                    dataPoints.push(rounded);
                    totalActiveDaily[dayIdx] += rounded;
                }
            }
        }

        datasets.push({
            label: `${s.name} (t½=${halfLife}d)`,
            data: dataPoints,
            borderColor: themeColors[idx % themeColors.length],
            backgroundColor: themeColors[idx % themeColors.length] + '1f',
            borderWidth: 2,
            pointRadius: 0,
            fill: true,
            tension: 0.35
        });
    });

    if (customStack.length > 1) {
        datasets.push({
            label: 'Combined Stack Load',
            data: totalActiveDaily.map(v => Math.round(v * 10) / 10),
            borderColor: '#ffffff',
            backgroundColor: 'transparent',
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            fill: false,
            tension: 0.35
        });
    }

    const peakMg = Math.max(...totalActiveDaily);
    const steadyWindow = totalActiveDaily.slice(Math.min(28, daysTotal - 14), Math.max(35, Math.min(daysTotal, 70)));
    const steadyMin = steadyWindow.length ? Math.min(...steadyWindow) : 0;
    const steadyMax = steadyWindow.length ? Math.max(...steadyWindow) : peakMg;
    const swingPct = steadyMax > 0 ? Math.round(((steadyMax - steadyMin) / steadyMax) * 100) : 0;

    const strip = document.getElementById('pk-metrics-strip');
    if (strip) {
        strip.innerHTML = `
            <span class="pk-stat">PEAK: <strong>${peakMg.toFixed(1)} mg</strong></span>
            <span class="pk-stat">SWING: <strong>±${Math.round(swingPct / 2)}%</strong></span>
        `;
    }

    const labels = Array.from({length: daysTotal + 1}, (_, i) => i % 7 === 0 ? `Wk ${i/7}` : `Day ${i}`);

    if (pkChartInstance) {
        pkChartInstance.destroy();
    }

    pkChartInstance = new Chart(ctxEl, {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { labels: { color: '#a1abb8', font: { family: 'JetBrains Mono', size: 10 } } },
                tooltip: {
                    backgroundColor: 'rgba(6,8,10,0.92)',
                    titleColor: '#00f0ff',
                    bodyColor: '#fff',
                    borderColor: 'rgba(0, 240, 255, 0.35)',
                    borderWidth: 1,
                    callbacks: {
                        label: (context) => `${context.dataset.label}: ${context.parsed.y.toFixed(1)} mg`
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.04)' },
                    ticks: {
                        color: '#a1abb8',
                        maxTicksLimit: 18,
                        callback: function(val, index) { return index % 7 === 0 ? `Wk ${index / 7}` : null; }
                    }
                },
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: '#a1abb8' },
                    title: { display: true, text: 'Active Depot Release (mg)', color: '#a1abb8', font: {size: 10} }
                }
            }
        }
    });
};

window.saveCustomStackToVault = async function() {
    if (customStack.length === 0) {
        showNotify("Add at least one compound to save stack.", 'warning');
        return;
    }
    const totalMg = customStack.reduce((sum, s) => sum + (parseFloat(s.dosage) || 0), 0);
    const listHtml = `<ul>${customStack.map(s => `<li><strong>${escapeHtml(s.name)}</strong> — ${s.dosage} mg/wk for ${s.weeks} weeks (Every ${s.freq}d)</li>`).join('')}</ul><p style="margin-top:8px;color:var(--accent)">Total Weekly Load: ${totalMg} mg/wk</p>`;
    await saveVaultRecord({
        id: 'stack_' + Date.now(),
        title: `CUSTOM_STACK // ${customStack.map(s => s.name.split(' ')[0]).join(' + ')}`,
        type: 'CUSTOM_STACK',
        timestamp: new Date().toISOString(),
        content: listHtml
    });
    showNotify("STACK_SAVED: Added to Research Vault.", 'success');
};

/* ═══════════════════════════════════════════════════════════════════════════
   COMPOUND COMPARISON MATRIX SYSTEM
   ═══════════════════════════════════════════════════════════════════════════ */

const COMPOUND_RATIOS = {
    'testosterone_enanthate': { anabolic: 100, androgenic: 100, mass: 8, strength: 8, fatLoss: 5, toxicity: 2, estrogen: 7 },
    'testosterone_cypionate': { anabolic: 100, androgenic: 100, mass: 8, strength: 8, fatLoss: 5, toxicity: 2, estrogen: 7 },
    'testosterone_propionate': { anabolic: 100, androgenic: 100, mass: 8, strength: 8, fatLoss: 6, toxicity: 2, estrogen: 6 },
    'testosterone_suspension': { anabolic: 100, androgenic: 100, mass: 9, strength: 9, fatLoss: 5, toxicity: 3, estrogen: 9 },
    'trenbolone_acetate': { anabolic: 500, androgenic: 500, mass: 10, strength: 10, fatLoss: 9, toxicity: 8, estrogen: 1 },
    'trenbolone_enanthate': { anabolic: 500, androgenic: 500, mass: 10, strength: 10, fatLoss: 9, toxicity: 8, estrogen: 1 },
    'nandrolone_decanoate': { anabolic: 125, androgenic: 37, mass: 9, strength: 7, fatLoss: 4, toxicity: 3, estrogen: 4 },
    'nandrolone_npp': { anabolic: 125, androgenic: 37, mass: 9, strength: 7, fatLoss: 5, toxicity: 3, estrogen: 4 },
    'oxandrolone': { anabolic: 400, androgenic: 24, mass: 5, strength: 7, fatLoss: 8, toxicity: 5, estrogen: 0 },
    'stanozolol': { anabolic: 320, androgenic: 30, mass: 6, strength: 9, fatLoss: 8, toxicity: 8, estrogen: 0 },
    'methandrostenolone': { anabolic: 210, androgenic: 60, mass: 9, strength: 9, fatLoss: 3, toxicity: 7, estrogen: 9 },
    'oxymetholone': { anabolic: 320, androgenic: 45, mass: 10, strength: 10, fatLoss: 2, toxicity: 10, estrogen: 8 },
    'drostanolone': { anabolic: 62, androgenic: 25, mass: 4, strength: 6, fatLoss: 9, toxicity: 2, estrogen: 0 },
    'primobolan': { anabolic: 88, androgenic: 44, mass: 6, strength: 5, fatLoss: 7, toxicity: 2, estrogen: 0 },
    'boldenone_undecylenate': { anabolic: 100, androgenic: 50, mass: 7, strength: 6, fatLoss: 5, toxicity: 2, estrogen: 3 }
};

function getCompoundRatios(c) {
    if (!c) return { anabolic: 100, androgenic: 100, mass: 5, strength: 5, fatLoss: 5, toxicity: 2, estrogen: 5 };
    
    const known = COMPOUND_RATIOS[c.id];
    if (known) return known;

    const imp = c.impact || {};
    const isOral = c.type === 'Oral' || c.folder?.includes('Oral');
    
    return {
        anabolic: 100 + (imp.blood || 3) * 30,
        androgenic: 50 + (imp.hair || 3) * 35,
        mass: Math.min(10, Math.max(1, (imp.blood || 3) + 3)),
        strength: Math.min(10, Math.max(1, (imp.joints || 3) + (imp.blood || 3))),
        fatLoss: Math.min(10, Math.max(1, 10 - (imp.heart || 3))),
        toxicity: isOral ? Math.max(7, imp.liver || 8) : Math.max(2, imp.liver || 2),
        estrogen: c.id.includes('testosterone') || c.id === 'methandrostenolone' ? 8 : isOral ? 5 : 2
    };
}

let compareRadarChartInstance = null;

function renderCompareRadarChart(c1, c2, r1, r2) {
    const canvas = document.getElementById('compareRadarChartCanvas');
    if (!canvas) return;

    if (compareRadarChartInstance) {
        compareRadarChartInstance.destroy();
    }

    compareRadarChartInstance = new Chart(canvas, {
        type: 'radar',
        data: {
            labels: ['Hypertrophy / Mass', 'Strength Power', 'Lipolysis / Fat Loss', 'Hepatic Strain', 'Estrogen Load'],
            datasets: [
                {
                    label: c1.name,
                    data: [r1.mass, r1.strength, r1.fatLoss, r1.toxicity, r1.estrogen],
                    borderColor: '#00f0ff',
                    backgroundColor: 'rgba(0, 240, 255, 0.2)',
                    borderWidth: 2,
                    pointBackgroundColor: '#00f0ff'
                },
                {
                    label: c2.name,
                    data: [r2.mass, r2.strength, r2.fatLoss, r2.toxicity, r2.estrogen],
                    borderColor: '#ff3a5c',
                    backgroundColor: 'rgba(255, 58, 92, 0.2)',
                    borderWidth: 2,
                    pointBackgroundColor: '#ff3a5c'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    angleLines: { color: 'rgba(255, 255, 255, 0.1)' },
                    grid: { color: 'rgba(255, 255, 255, 0.1)' },
                    pointLabels: {
                        color: '#a1abb8',
                        font: { family: 'DM Sans', size: 11, weight: 'bold' }
                    },
                    ticks: {
                        color: 'rgba(255, 255, 255, 0.4)',
                        backdropColor: 'transparent',
                        suggestedMin: 0,
                        suggestedMax: 10
                    }
                }
            },
            plugins: {
                legend: {
                    labels: { color: '#ffffff', font: { family: 'DM Sans', size: 12 } }
                }
            }
        }
    });
}

function generateSynergyAnalysis(c1, c2, r1, r2) {
    const isBothOrals = (c1.type === 'Oral' || c1.folder?.includes('Oral')) && (c2.type === 'Oral' || c2.folder?.includes('Oral'));
    const is19NorCollision = (c1.id.includes('trenbolone') || c1.id.includes('nandrolone')) && (c2.id.includes('trenbolone') || c2.id.includes('nandrolone'));
    const hasTestBase = c1.id.includes('testosterone') || c2.id.includes('testosterone') || c1.id === 'sustanon' || c2.id === 'sustanon';

    let alertHtml = '';
    if (isBothOrals) {
        alertHtml = `<div class="synergy-alert alert-critical"><i class="fas fa-exclamation-triangle"></i> <strong>CRITICAL HEPATIC STRAIN:</strong> Both ${c1.name} and ${c2.name} are C17-alpha alkylated orals. Running them together dramatically increases liver enzyme stress (ALT/AST) and lipid degradation. Mandatory TUDCA (500mg-1000mg/day) + NAC recommended.</div>`;
    } else if (is19NorCollision) {
        alertHtml = `<div class="synergy-alert alert-warning"><i class="fas fa-radiation"></i> <strong>PROGESTIN COLLISION:</strong> Both compounds are 19-nor derivatives. Stacking them together compounds prolactin elevation risk, severe HPTA shutdown, and potential progesterone-induced side effects. Cabergoline or P-5-P monitoring advised.</div>`;
    } else if (!hasTestBase && (c1.category === 'anabolic' || c2.category === 'anabolic')) {
        alertHtml = `<div class="synergy-alert alert-warning"><i class="fas fa-ban"></i> <strong>ENDOCRINE VOID:</strong> Neither compound is a Testosterone base. Running this stack without a physiological testosterone anchor will cause complete zero-estrogen lethargy, libido crash, and mood degradation.</div>`;
    } else {
        alertHtml = `<div class="synergy-alert alert-optimal"><i class="fas fa-check-circle"></i> <strong>COMPATIBLE PHARMACOLOGICAL PAIRING:</strong> ${c1.name} + ${c2.name} display distinct receptor affinity profiles. When combined under proper clinical supervision, they provide complementary pathways without direct compound collisions.</div>`;
    }

    return `
        ${alertHtml}
        <div class="synergy-breakdown">
            <div class="synergy-item">
                <span class="syn-lbl">Anabolic Multiplier:</span>
                <span class="syn-val">${Math.round((r1.anabolic + r2.anabolic) / 2)} Total Index</span>
            </div>
            <div class="synergy-item">
                <span class="syn-lbl">Estrogen Synergy:</span>
                <span class="syn-val">${r1.estrogen > 4 && r2.estrogen > 4 ? 'High Cumulative Aromatization (AI Recommended)' : (r1.estrogen === 0 || r2.estrogen === 0) ? 'Dry / Low Water Retention Protocol' : 'Moderate Aromatization'}</span>
            </div>
        </div>
    `;
}

window.swapCompareCompounds = function() {
    const selA = document.getElementById('compare-select-a');
    const selB = document.getElementById('compare-select-b');
    if (selA && selB) {
        const tmp = selA.value;
        selA.value = selB.value;
        selB.value = tmp;
        window.updateComparison();
    }
};

window.loadCompareView = function() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if (document.getElementById('matrix-nav-btn')) document.getElementById('matrix-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "COMPOUND_COMPARISON_MATRIX";

    const mount = document.getElementById('article-mount');
    mount.innerHTML = `
        <div class="compare-view-container">
            <div class="compare-header">
                <h1><i class="fas fa-balance-scale"></i> Pharmacological Comparison Matrix</h1>
                <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 25px;">Select two substances from the databank to run a head-to-head analytical breakdown, side-by-side metric comparison, and Cortex radar overlay.</p>
            </div>

            <div class="compare-selectors">
                <div class="comp-select-wrap">
                    <label><i class="fas fa-flask" style="color:var(--accent);"></i> SUBSTANCE ALPHA</label>
                    <select id="compare-select-a" class="compare-dropdown" onchange="window.updateComparison()"></select>
                </div>
                <button class="comp-vs-badge comp-swap-btn" onclick="window.swapCompareCompounds()" title="Swap Substances"><i class="fas fa-exchange-alt"></i></button>
                <div class="comp-select-wrap">
                    <label><i class="fas fa-vial" style="color:#ff3a5c;"></i> SUBSTANCE BETA</label>
                    <select id="compare-select-b" class="compare-dropdown" onchange="window.updateComparison()"></select>
                </div>
            </div>

            <div id="compare-content-body"></div>
        </div>
    `;

    const selectA = document.getElementById('compare-select-a');
    const selectB = document.getElementById('compare-select-b');

    const sortedCompounds = [...WIKI_DATA].sort((a, b) => a.name.localeCompare(b.name));

    sortedCompounds.forEach(c => {
        const optA = document.createElement('option');
        optA.value = c.id;
        optA.innerText = `${c.name} (${c.type || 'Substance'})`;
        selectA.appendChild(optA);

        const optB = document.createElement('option');
        optB.value = c.id;
        optB.innerText = `${c.name} (${c.type || 'Substance'})`;
        selectB.appendChild(optB);
    });

    const presetA = window._comparePresetA;
    window._comparePresetA = null;
    const defaultA = (presetA && sortedCompounds.find(c => c.id === presetA))
        ? presetA
        : (sortedCompounds.find(c => c.id.includes('testosterone_enanthate')) ? 'testosterone_enanthate' : sortedCompounds[0]?.id);
    const defaultB = defaultA !== 'nandrolone_decanoate' && sortedCompounds.find(c => c.id.includes('nandrolone_decanoate'))
        ? 'nandrolone_decanoate'
        : (sortedCompounds.find(c => c.id !== defaultA)?.id || sortedCompounds[1]?.id);

    if (selectA) selectA.value = defaultA;
    if (selectB) selectB.value = defaultB;

    window.updateComparison();
};

window.updateComparison = function() {
    const idA = document.getElementById('compare-select-a')?.value;
    const idB = document.getElementById('compare-select-b')?.value;

    if (!idA || !idB) return;

    const c1 = WIKI_DATA.find(x => x.id === idA);
    const c2 = WIKI_DATA.find(x => x.id === idB);

    if (!c1 || !c2) return;

    const body = document.getElementById('compare-content-body');
    if (!body) return;

    const ratiosA = getCompoundRatios(c1);
    const ratiosB = getCompoundRatios(c2);

    const catNameA = (CATEGORIES[c1.category]?.name || c1.category || 'N/A').toUpperCase();
    const catNameB = (CATEGORIES[c2.category]?.name || c2.category || 'N/A').toUpperCase();

    body.innerHTML = `
        <div class="compare-grid">
            <!-- Left Card -->
            <div class="compare-card compare-card-left">
                <div class="comp-card-badge">${c1.type || 'Substance'}</div>
                <h2 style="color:var(--accent); margin-bottom: 5px;">${c1.name}</h2>
                <div class="comp-esters">${c1.esters || 'Unesterified'}</div>
                <p class="comp-overview">${c1.overview || ''}</p>

                <div class="comp-stats-table">
                    <div class="comp-row">
                        <span class="comp-lbl">Category</span>
                        <span class="comp-val">${catNameA}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Anabolic Rating</span>
                        <span class="comp-val" style="color:var(--accent); font-weight:bold;">${ratiosA.anabolic}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Androgenic Rating</span>
                        <span class="comp-val" style="color:var(--accent2); font-weight:bold;">${ratiosA.androgenic}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Estrogenic Activity</span>
                        <span class="comp-val">${ratiosA.estrogen > 4 ? '<span style="color:var(--red);">HIGH / AROMATIZING</span>' : ratiosA.estrogen > 0 ? '<span style="color:#ffaa00;">MODERATE</span>' : '<span style="color:#00ffaa;">NONE / AI EFFECT</span>'}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Hepatic Strain</span>
                        <span class="comp-val">${c1.type === 'Oral' || c1.folder?.includes('Oral') ? '<span style="color:var(--red);">HIGH (C17-aa)</span>' : '<span style="color:#00ffaa;">LOW / NONE</span>'}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Dosage Range</span>
                        <span class="comp-val">${c1.dosage || 'See clinical guide'}</span>
                    </div>
                </div>
            </div>

            <!-- Right Card -->
            <div class="compare-card compare-card-right">
                <div class="comp-card-badge" style="background: rgba(255, 58, 92, 0.1); color: #ff3a5c; border-color: rgba(255, 58, 92, 0.3);">${c2.type || 'Substance'}</div>
                <h2 style="color:#ff3a5c; margin-bottom: 5px;">${c2.name}</h2>
                <div class="comp-esters">${c2.esters || 'Unesterified'}</div>
                <p class="comp-overview">${c2.overview || ''}</p>

                <div class="comp-stats-table">
                    <div class="comp-row">
                        <span class="comp-lbl">Category</span>
                        <span class="comp-val">${catNameB}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Anabolic Rating</span>
                        <span class="comp-val" style="color:#ff3a5c; font-weight:bold;">${ratiosB.anabolic}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Androgenic Rating</span>
                        <span class="comp-val" style="color:#ffaa00; font-weight:bold;">${ratiosB.androgenic}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Estrogenic Activity</span>
                        <span class="comp-val">${ratiosB.estrogen > 4 ? '<span style="color:var(--red);">HIGH / AROMATIZING</span>' : ratiosB.estrogen > 0 ? '<span style="color:#ffaa00;">MODERATE</span>' : '<span style="color:#00ffaa;">NONE / AI EFFECT</span>'}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Hepatic Strain</span>
                        <span class="comp-val">${c2.type === 'Oral' || c2.folder?.includes('Oral') ? '<span style="color:var(--red);">HIGH (C17-aa)</span>' : '<span style="color:#00ffaa;">LOW / NONE</span>'}</span>
                    </div>
                    <div class="comp-row">
                        <span class="comp-lbl">Dosage Range</span>
                        <span class="comp-val">${c2.dosage || 'See clinical guide'}</span>
                    </div>
                </div>
            </div>
        </div>

        <!-- Radar Overlay Section -->
        <div class="compare-radar-section">
            <div class="comp-section-title"><i class="fas fa-spider"></i> CORTEX RADAR MATRIX OVERLAY</div>
            <div style="position: relative; height: 320px; width: 100%; margin-top: 15px;">
                <canvas id="compareRadarChartCanvas"></canvas>
            </div>
        </div>

        <!-- Interaction / Synergy Analysis -->
        <div class="compare-synergy-section">
            <div class="comp-section-title"><i class="fas fa-brain"></i> STACK COLLISION & SYNERGY DIAGNOSTIC</div>
            <div class="synergy-card">
                ${generateSynergyAnalysis(c1, c2, ratiosA, ratiosB)}
            </div>
        </div>
    `;

    renderCompareRadarChart(c1, c2, ratiosA, ratiosB);
};

function generateCycle() {
    const age = parseInt(document.getElementById('gen-age').value);
    const weight = parseInt(document.getElementById('gen-weight').value);
    let bf = parseInt(document.getElementById('gen-bf').value);
    const exp = document.getElementById('gen-exp').value;
    let goal = document.getElementById('gen-goal').value;

    const resultDiv = document.getElementById('cycle-result');
    resultDiv.style.display = 'block';

    if (!age || !weight || !bf) {
        resultDiv.innerHTML = `<div class="warning-msg">[!] ERROR: Incomplete biological input parameters. Fields cannot be empty.</div>`;
        return;
    }

    if (age < 18) {
        resultDiv.innerHTML = `
            <div class="warning-msg">[!] PROTOCOL DENIED: Neurological/Endocrine Immaturity.</div>
            <p style="color: #a1abb8; line-height: 1.6; font-size: 14px;">Subject age (${age}) is below safe threshold. Running suppressive androgens before age 18 permanently stunts frontal lobe maturation, physical growth plates, and severely limits HPTA baseline stabilization. Protocol aborted.</p>
        `;
        return;
    }

    let warning = '';
    if (bf > 15 && goal === 'bulk') {
        warning = `<div class="warning-msg">[!] AROMATIZATION RISK: ${bf}% bodyfat detected. Initiating a caloric surplus and high androgens at this metric triggers compounding estrogen conversion. Goal overridden to Fat Loss protocol.</div>`;
        goal = 'cut';
    }

    let cycleTitle = '';
    let compounds = [];
    let pct = 'Nolvadex 20mg/day (4 weeks) + Enclomiphene 12.5mg/day (4 weeks). Wait exactly 18 days after last injection to clear active esters.';
    let support = ['Omega 3 (4g/day)', 'Daily LISS Cardio (30 mins minimum)', 'Hydration (1.5-2 Gal/day)'];

    if (exp === 'virgin') {
        cycleTitle = 'Base Test Protocol (Beginner)';
        compounds = [
            'Testosterone Enanthate or Cypionate: 300mg - 400mg weekly (Split into E3.5D injections).',
            'Duration: 16 weeks.'
        ];
        support.push('Aromatase Inhibitor (Arimidex): 0.25mg only upon acute nipple sensitivity.');
        if (goal === 'cut') compounds.push('Optional Anavar (Oxandrolone): 20mg/day for the final 6 weeks to preserve strength in deficit.');
    } 
    else if (exp === 'intermediate') {
        if (goal === 'bulk') {
            cycleTitle = 'Mass Accrual Architecture';
            compounds = [
                'Testosterone Enanthate: 500mg weekly.',
                'Nandrolone Decanoate (Deca): 300mg weekly.',
                'Dianabol Kickstart: 30mg daily (Weeks 1-4 only)',
                'Duration: 16 weeks.'
            ];
            support.push('Cabergoline: 0.25mg twice weekly (prolactin management for 19-nors).');
            support.push('TUDCA 500mg (hepatic cellular support for oral kickstart).');
        } else {
            cycleTitle = 'Aesthetic Hardening Protocol';
            compounds = [
                'Testosterone Propionate: 200mg weekly.',
                'Masteron Propionate (Drostanolone): 300mg weekly.',
                'Duration: 10-12 weeks.'
            ];
            if (goal === 'cut') compounds.push('Winstrol: 50mg daily (Weeks 8-12) for extreme subcutaneous water shedding.');
        }
    } 
    else if (exp === 'advanced') {
        pct = 'No PCT mapped. Proceed to TRT/Cruise: 120-150mg Testosterone weekly.';
        if (goal === 'bulk') {
            cycleTitle = 'Advanced Hypertrophy (Blast Phase)';
            compounds = [
                'Testosterone Cypionate: 600mg weekly.',
                'Equipoise (Boldenone): 600mg weekly.',
                'rHGH (Human Growth Hormone): 4 IU daily.'
            ];
            support.push('Telmisartan: 40mg daily (Blood pressure gating).');
            support.push('Arimidex 0.5mg EOD.');
        } else {
            cycleTitle = 'Extreme Conditioning Protocol';
            compounds = [
                'Testosterone Propionate: 150mg weekly (Base).',
                'Trenbolone Acetate: 300mg weekly.',
                'Masteron Propionate: 400mg weekly.'
            ];
            support.push('Clenbuterol: 40mcg titrated up to 80mcg daily.');
            support.push('T3 (Cytomel): 25-50mcg daily.');
            support.push('Cabergoline 0.25mg twice weekly.');
        }
    }

    let cycleHTML = `<h3>🎯 ${cycleTitle}</h3>`;
    if (warning) cycleHTML += warning;
    
    cycleHTML += `<h4>1. Core Endocrine Layout</h4><ul>`;
    compounds.forEach(c => cycleHTML += `<li>${c}</li>`);
    cycleHTML += `</ul>`;

    cycleHTML += `<h4>2. Ancillary Risk Mitigation</h4><ul>`;
    support.forEach(s => cycleHTML += `<li>${s}</li>`);
    cycleHTML += `</ul>`;

    cycleHTML += `<h4>3. Recovery & Clearance (PCT)</h4><p style="color:var(--text);font-family:var(--font-m); margin-bottom: 15px;">${pct}</p>`;

    let training = '';
    let nutrition = '';

    if (goal === 'bulk') {
        training = '<strong>Push/Pull/Legs (6 Days/Week):</strong> Focus entirely on mechanical tension and progressive overload in the 8-12 rep range. Since recovery is exponentially enhanced by androgens, push sets closer to absolute failure without fear of CNS burnout. Minimize cardio to 20m 3x/week for heart health.';
        let targetCals = weight * 18 + 500;
        nutrition = `<strong>Hypertrophy Surplus:</strong> Target ~${targetCals} kcal/day. Base macros: ${Math.round(weight * 1.2)}g Protein, ${Math.round(weight * 0.4)}g Fats, and the remainder entirely from clean carbohydrates (rice, oats, potatoes). Load 50% of your daily carbs pre- and post-workout to leverage extreme AAS-induced glycogen storage.`;
    } 
    else if (goal === 'cut') {
        training = '<strong>Upper/Lower (4 Days/Week):</strong> The goal is muscle preservation, NOT building. Keep rep ranges in the heavy 4-8 range to force the body to keep the tissue. Volume must drop by 30% to prevent extreme cortisol spikes in a deficit. Add 45 minutes of LISS cardio daily.';
        let targetCals = Math.round(weight * 14 - 500);
        nutrition = `<strong>Deficit Architecture:</strong> Target ~${targetCals} kcal/day. Base macros: ${Math.round(weight * 1.4)}g Protein (high protein prevents catabolism), ${Math.round(weight * 0.3)}g Fats. Carbohydrates must be aggressively restricted and consumed strictly in the 2-hour window around your workout.`;
    }
    else { // recomp
        training = '<strong>Heavy Compounds + Metabolic Conditioning:</strong> Combine heavy compound lifting (Squat/Bench/Deadlift) with short, intense metabolic conditioning. The goal is to signal for muscle growth while keeping the heart rate pinned to burn fat.';
        let targetCals = Math.round(weight * 15);
        nutrition = `<strong>Carb Cycling (Maintenance):</strong> Target ~${targetCals} kcal/day. Base macros: ${Math.round(weight * 1.2)}g Protein. Eat high carbs on the days you lift heavy, and drop carbs to near-zero (high fat/protein) on your rest and cardio days to aggressively strip bodyfat while maintaining mass.`;
    }

    cycleHTML += `<h4>4. Nutritional Directives</h4><p style="color:#a1abb8; line-height: 1.6; font-size: 14px; margin-bottom: 15px;">${nutrition}</p>`;
    cycleHTML += `<h4>5. Biomechanics & Training</h4><p style="color:#a1abb8; line-height: 1.6; font-size: 14px; margin-bottom: 15px;">${training}</p>`;

    resultDiv.innerHTML = cycleHTML;
    document.getElementById('download-protocol-btn').style.display = 'block';
    document.getElementById('save-protocol-btn').style.display = 'block';
}

window.downloadProtocol = function() {
    const content = document.getElementById('cycle-result').innerText;
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ECLIPSE_PROTOCOL_${new Date().getTime()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
}

function getVaultStorageKey() {
    const userKey = (currentUser && currentUser.username) ? currentUser.username : 'guest';
    return 'eclipse_vault_' + userKey;
}

function getLocalVaultItems() {
    const key = getVaultStorageKey();
    let items = safeJsonParse(localStorage.getItem(key), []);
    // Merge legacy 'eclipse_vault' once if present
    const legacy = safeJsonParse(localStorage.getItem('eclipse_vault'), []);
    if (legacy.length > 0 && key === 'eclipse_vault_guest') {
        const mergedIds = new Set(items.map(i => i.id));
        legacy.forEach(item => {
            if (item && !mergedIds.has(item.id)) items.push(item);
        });
        localStorage.setItem(key, JSON.stringify(items));
        localStorage.removeItem('eclipse_vault');
    }
    return items.map((item, idx) => ({
        id: item.id || ('vault_' + idx + '_' + (item.date || Date.now())),
        title: item.title || 'UNTITLED_ENTRY',
        type: item.type || 'PROTOCOL',
        timestamp: item.timestamp || item.date || new Date().toISOString(),
        content: item.content || formatLegacyVaultContent(item)
    }));
}

function formatLegacyVaultContent(item) {
    if (!item) return '';
    if (item.markers) {
        const rows = Object.values(item.markers).map(m =>
            `<span class="vault-chip">${escapeHtml(m.name)}: <strong>${escapeHtml(m.value)} ${escapeHtml(m.unit)}</strong></span>`
        ).join(' ');
        return `<div class="vault-chips-wrap">${rows}</div>`;
    }
    if (item.cals) {
        return `<p><strong>${item.cals} kcal/day</strong> &bull; Protein: <strong>${item.p}g</strong> &bull; Carbs: <strong>${item.c}g</strong> &bull; Fat: <strong>${item.f}g</strong> (${escapeHtml(item.cadence || 'Standard')})</p>`;
    }
    return '';
}

async function saveVaultRecord(entry) {
    const normalized = {
        id: entry.id || ('entry_' + Date.now()),
        title: entry.title || 'RESEARCH_ENTRY',
        type: entry.type || 'PROTOCOL',
        timestamp: entry.timestamp || new Date().toISOString(),
        content: entry.content || ''
    };

    if (sb && currentUser) {
        const { error } = await sb.from('vault').insert([{
            user_id: currentUser.username,
            data: normalized
        }]);
        if (error) {
            showNotify("CLOUD_SAVE_FAILED: " + error.message, 'error');
            return false;
        }
    } else {
        const key = getVaultStorageKey();
        const vault = getLocalVaultItems();
        vault.push(normalized);
        localStorage.setItem(key, JSON.stringify(vault));
    }
    return true;
}

window.saveProtocolToVault = async function() {
    const content = document.getElementById('cycle-result').innerHTML;
    const title = document.querySelector('#cycle-result h3')?.innerText || "Untitled Protocol";
    const ok = await saveVaultRecord({
        id: 'prot_' + Date.now(),
        title: title,
        content: content,
        timestamp: new Date().toISOString(),
        type: 'AI_ARCHITECT'
    });
    if (ok) showNotify("PROTOCOL_SYNCED: Saved to Research Vault.", 'success');
};

window._vaultFilter = 'ALL';

window.setVaultFilter = function(filterType) {
    window._vaultFilter = filterType;
    document.querySelectorAll('.vault-filter-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === filterType);
    });
    renderVaultItems();
};

window.exportVaultJson = function() {
    const data = {
        exportedAt: new Date().toISOString(),
        operator: currentUser ? currentUser.username : 'guest',
        bookmarks: Array.from(bookmarkedCompounds),
        records: getLocalVaultItems()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eclipse_vault_backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotify("VAULT_BACKUP: Exported JSON archive.", 'success');
};

function loadVaultView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('vault-nav-btn')) document.getElementById('vault-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "RESEARCH_VAULT";

    const mount = document.getElementById('article-mount');

    mount.innerHTML = `
        <div class="vault-view">
            <div class="vault-header">
                <div class="vault-header-top">
                    <div>
                        <h2><i class="fas fa-archive"></i> RESEARCH_VAULT // QUICK VAULT & DOSSIER</h2>
                        <p>Personalized hub of starred databank substances, saved protocol stacks, bloodwork panels, and nutrition dossiers.</p>
                    </div>
                    <button class="cyber-btn tiny" onclick="window.exportVaultJson()" style="margin:0; padding:8px 14px; font-size:10px; border-color:var(--accent); color:var(--accent);">
                        <i class="fas fa-download"></i> EXPORT_BACKUP
                    </button>
                </div>
            </div>

            <!-- Pinned Substances Quick Vault -->
            <div class="vault-section">
                <div class="vault-section-title"><i class="fas fa-star" style="color:#ffaa00;"></i> PINNED SUBSTANCES (${bookmarkedCompounds.size})</div>
                <div id="pinned-substances-grid" class="pinned-grid"></div>
            </div>

            <!-- Saved Cycles & Dossier -->
            <div class="vault-section" style="margin-top: 35px;">
                <div class="vault-section-title-row">
                    <div class="vault-section-title" style="margin:0;"><i class="fas fa-history"></i> SAVED PROTOCOLS & CLINICAL DOSSIERS</div>
                    <div class="vault-filters">
                        <button class="vault-filter-pill ${window._vaultFilter==='ALL'?'active':''}" data-filter="ALL" onclick="window.setVaultFilter('ALL')">ALL</button>
                        <button class="vault-filter-pill ${window._vaultFilter==='PROTOCOLS'?'active':''}" data-filter="PROTOCOLS" onclick="window.setVaultFilter('PROTOCOLS')">PROTOCOLS</button>
                        <button class="vault-filter-pill ${window._vaultFilter==='BLOODWORK'?'active':''}" data-filter="BLOODWORK" onclick="window.setVaultFilter('BLOODWORK')">BLOODWORK</button>
                        <button class="vault-filter-pill ${window._vaultFilter==='DIET'?'active':''}" data-filter="DIET" onclick="window.setVaultFilter('DIET')">NUTRITION</button>
                    </div>
                </div>
                ${!currentUser ? `
                    <div class="guest-notice-strip" style="margin-top:12px;">
                        <span><i class="fas fa-hdd"></i> LOCAL_BROWSER_STORAGE // Records saved in browser; enroll BIO-ID for named profile separation</span>
                        <button onclick="document.getElementById('bioIdBtn').click()" class="mini-auth-btn">ENROLL BIO-ID</button>
                    </div>
                ` : ''}
                <div id="vault-list" class="vault-list" style="margin-top: 15px;">
                    <div class="loading-msg">SYNCHRONIZING_WITH_VAULT...</div>
                </div>
            </div>
        </div>
    `;

    renderPinnedSubstances();
    renderVaultItems();
}

function renderPinnedSubstances() {
    const grid = document.getElementById('pinned-substances-grid');
    if (!grid) return;

    if (bookmarkedCompounds.size === 0) {
        grid.innerHTML = `
            <div class="empty-pinned-msg">
                <i class="far fa-star" style="font-size: 24px; color: var(--muted); margin-bottom: 10px;"></i>
                <div>No substances currently pinned to your Quick Vault.</div>
                <div style="font-size: 11px; color: var(--muted); margin-top: 4px;">Click the star icon <i class="far fa-star"></i> on any compound to save it here for instant reference.</div>
            </div>
        `;
        return;
    }

    const pinnedItems = Array.from(bookmarkedCompounds).map(id => WIKI_DATA.find(x => x.id === id)).filter(Boolean);

    grid.innerHTML = pinnedItems.map(item => `
        <div class="pinned-card glass-card">
            <div class="pinned-card-header">
                <span class="pinned-badge">${escapeHtml(item.type || 'Substance')}</span>
                <button class="pinned-unpin-btn" onclick="toggleBookmark('${item.id}', event)" title="Remove Bookmark">
                    <i class="fas fa-star" style="color:#ffaa00;"></i>
                </button>
            </div>
            <h3 class="pinned-title">${escapeHtml(item.name)}</h3>
            <div class="pinned-category">${escapeHtml((CATEGORIES[item.category]?.name || item.category || '').toUpperCase())}</div>
            <p class="pinned-desc">${escapeHtml((item.overview || '').substring(0, 85))}...</p>
            <div class="pinned-actions">
                <button class="pinned-act-btn" onclick="loadArticle('${item.id}')"><i class="fas fa-eye"></i> VIEW</button>
                <button class="pinned-act-btn highlight" onclick="window.addToStackFromVault('${item.id}')"><i class="fas fa-plus"></i> STACK</button>
            </div>
        </div>
    `).join('');
}

window.addToStackFromVault = function(id) {
    window.addToStackAndOpen(id);
};

async function renderVaultItems() {
    const listEl = document.getElementById('vault-list');
    if (!listEl) return;
    let items = [];

    if (sb && currentUser) {
        const { data } = await sb.from('vault').select('*').eq('user_id', currentUser.username);
        if (data) items = data.map(d => d.data);
    } else {
        items = getLocalVaultItems();
    }

    const filter = window._vaultFilter || 'ALL';
    if (filter === 'PROTOCOLS') {
        items = items.filter(i => ['AI_ARCHITECT', 'CUSTOM_STACK', 'PROTOCOL', 'RECON_CALC'].includes(String(i.type).toUpperCase()));
    } else if (filter === 'BLOODWORK') {
        items = items.filter(i => String(i.type).toUpperCase() === 'BLOODWORK');
    } else if (filter === 'DIET') {
        items = items.filter(i => String(i.type).toUpperCase() === 'DIET');
    }

    if (items.length === 0) {
        listEl.innerHTML = `
            <div class="empty-vault-msg">
                <i class="fas fa-folder-open"></i>
                <p>No saved ${filter === 'ALL' ? '' : filter.toLowerCase() + ' '}entries yet. Save protocols in Cycle Architect, Bloodwork Lab, Diet Planner, or Recon Lab to populate your Vault.</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = [...items].reverse().map(item => `
        <div class="vault-card">
            <div class="vault-card-header">
                <div class="vault-card-title">${escapeHtml(item.title)}</div>
                <div class="vault-card-meta">${escapeHtml(String(item.type).toUpperCase())} // ${new Date(item.timestamp).toLocaleDateString()}</div>
            </div>
            <div class="vault-card-body">${item.content}</div>
            <div class="vault-card-actions">
                <button class="cyber-btn tiny" onclick="deleteFromVault('${escapeHtml(item.id)}')">DELETE_ENTRY</button>
            </div>
        </div>
    `).join('');
}

window.deleteFromVault = async function(id) {
    showConfirm("PERMANENT_DELETE: Are you sure you want to purge this data log from the vault?", async () => {
        if (sb && currentUser) {
            showNotify("CLOUD_DELETE: Not implemented for MVP. Please use local mode.");
        } else {
            const key = getVaultStorageKey();
            let vault = getLocalVaultItems().filter(v => v.id !== id);
            localStorage.setItem(key, JSON.stringify(vault));
            renderVaultItems();
            showNotify("ENTRY_PURGED: Data log removed.", 'success');
        }
    });
};

// Synthesis Oracle View
function loadSynthesisView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('synthesis-nav-btn')) document.getElementById('synthesis-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "SYNTHESIS ORACLE";

    const mount = document.getElementById('article-mount');
    const synthesized = WIKI_DATA.filter(d => d.synthesis);

    mount.innerHTML = `
        <div class="synthesis-oracle-view">
            <h1><i class="fas fa-flask"></i> Manufacturing Intelligence</h1>
            <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 25px; line-height: 1.6;">Access technical dossiers regarding the chemical synthesis, microbial expression, and cultivation origins across ${synthesized.length} indexed compounds.</p>
            
            <div class="search-oracle-wrap">
                <input type="text" id="oracle-search" placeholder="Type a substance (e.g. Testosterone, HGH, BPC-157...)" autocomplete="off">
            </div>

            <div id="oracle-results" class="oracle-results-grid">
                ${renderOracleResults(synthesized)}
            </div>
        </div>
    `;

    if (window.innerWidth > 768) document.getElementById('oracle-search').focus();
    document.getElementById('oracle-search').addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        const filtered = synthesized.filter(d => d.name.toLowerCase().includes(term) || (d.type || '').toLowerCase().includes(term));
        document.getElementById('oracle-results').innerHTML = renderOracleResults(filtered);
    });
}

function renderOracleResults(items) {
    if (items.length === 0) return '<div class="no-results">NO SYNTHESIS DATA FOUND FOR THIS PARAMETER</div>';
    
    return items.map(item => `
        <div class="oracle-card" onclick="showSynthesisDetail('${item.id}')">
            <div class="oracle-card-header">
                <span class="oracle-card-name">${item.name}</span>
                <span class="oracle-card-type">${item.type}</span>
            </div>
            <div class="oracle-card-body">
                <div class="synthesis-snippet">${item.synthesis.substring(0, 100)}...</div>
                <div class="oracle-action">INITIALIZE_BLUEPRINT</div>
            </div>
        </div>
    `).join('');
}

function showSynthesisDetail(id) {
    const item = WIKI_DATA.find(d => d.id === id);
    if (!item) return;

    const mount = document.getElementById('oracle-results');
    
    mount.innerHTML = `
        <div class="blueprint-view">
            <div class="blueprint-header">
                <button class="back-btn" onclick="loadSynthesisView()"><i class="fas fa-arrow-left"></i> BACK_TO_INDEX</button>
                <div class="blueprint-title">
                    <span class="bp-name">${item.name.toUpperCase()}</span>
                    <span class="bp-subtitle">MANUFACTURING_BLUEPRINT // REF_${item.id.toUpperCase()}</span>
                </div>
            </div>

            ${item.location ? `
                <div class="blueprint-location-strip">
                    <i class="fas fa-globe-americas"></i> <strong>Sourcing & Cultivation Hubs:</strong> ${item.location}
                </div>
            ` : ''}

            <div class="blueprint-content">
                <div class="blueprint-graphic">
                    <div class="bp-molecule-icon">⚗</div>
                    <div class="bp-grid-overlay"></div>
                    <div class="bp-spec-lines">
                        <div class="spec-line" style="top: 20%; left: 10%;">[MOLECULAR_WEIGHT: ${Math.floor(Math.random()*400)+100} g/mol]</div>
                        <div class="spec-line" style="top: 50%; right: 10%;">[PURITY_THRESHOLD: 99.8%]</div>
                        <div class="spec-line" style="bottom: 20%; left: 30%;">[SYNTHETIC_ORIGIN: ${item.type.toUpperCase()}]</div>
                    </div>
                </div>

                <div class="blueprint-text-panel">
                    <h3>TECHNICAL_SYNTHESIS_PROTOCOL</h3>
                    
                    ${item.ingredients ? `
                        <div class="blueprint-ingredients-panel">
                            <h4>REQUIRED_REAGENTS_&_INPUTS</h4>
                            <div class="ingredients-list">
                                ${item.ingredients.map(ing => `<span class="ing-tag">${ing}</span>`).join('')}
                            </div>
                        </div>
                    ` : ''}

                    <div class="bp-detailed-text">
                        ${item.synthesisSteps ? `
                            <div class="synthesis-steps">
                                ${item.synthesisSteps.map((step, index) => `
                                    <div class="step-item">
                                        <div class="step-num">${String(index + 1).padStart(2, '0')}</div>
                                        <div class="step-content">${step}</div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `
                            <p>${item.synthesis}</p>
                        `}
                        <br>
                        <strong>Clinical Assessment:</strong> The structural integrity of ${item.name} is maintained through stringent temperature control and solvent purification stages. Any deviation in the synthesis path results in cytotoxic byproducts.
                    </div>

                    ${item.storage ? `
                        <div class="blueprint-storage-panel">
                            <h4>STABILITY_&_STORAGE_DOSSIER</h4>
                            <div class="storage-content">
                                <div class="storage-item">
                                    <i class="fas fa-thermometer-half"></i>
                                    <span>${item.storage.temp || '15-25°C (Ambient)'}</span>
                                </div>
                                <div class="storage-item">
                                    <i class="fas fa-sun"></i>
                                    <span>${item.storage.light || 'Protect from UV'}</span>
                                </div>
                                <div class="storage-item">
                                    <i class="fas fa-hourglass-end"></i>
                                    <span>${item.storage.shelf || '24-36 Months'}</span>
                                </div>
                            </div>
                            <p class="storage-notes">${item.storage.notes || ''}</p>
                        </div>
                    ` : ''}

                    
                    <div class="bp-indicators">
                        <div class="bp-indicator">
                            <div class="ind-label">REACTION_STABILITY</div>
                            <div class="ind-bar"><div class="ind-fill" style="width: 94%"></div></div>
                        </div>
                        <div class="bp-indicator">
                            <div class="ind-label">BIOAVAILABILITY</div>
                            <div class="ind-bar"><div class="ind-fill" style="width: 88%"></div></div>
                        </div>
                    </div>

                    <button class="cyber-btn" onclick="loadArticle('${item.id}')" style="border-color: var(--accent); color: var(--accent); margin-top: 30px;">VIEW_FULL_CLINICAL_PROFILE</button>
                </div>
            </div>
        </div>
    `;
}

// ==========================================
// INTERACTIVE BLOODWORK LAB ANALYZER
// ==========================================
let bwSex = 'male';

const BW_MARKERS = [
    { id: 'alt',   name: 'ALT',              unit: 'U/L',    panel: 'liver',         icon: 'fa-disease',       placeholder: '25' },
    { id: 'ast',   name: 'AST',              unit: 'U/L',    panel: 'liver',         icon: 'fa-disease',       placeholder: '22' },
    { id: 'tt',    name: 'Total Testosterone',unit: 'ng/dL',  panel: 'hormonal',      icon: 'fa-mars',          placeholder: '650' },
    { id: 'ft',    name: 'Free Testosterone', unit: 'pg/mL',  panel: 'hormonal',      icon: 'fa-mars',          placeholder: '18' },
    { id: 'e2',    name: 'Estradiol (E2)',    unit: 'pg/mL',  panel: 'hormonal',      icon: 'fa-venus-mars',    placeholder: '28' },
    { id: 'prl',   name: 'Prolactin',         unit: 'ng/mL',  panel: 'hormonal',      icon: 'fa-brain',         placeholder: '10' },
    { id: 'hct',   name: 'Hematocrit',        unit: '%',      panel: 'hematological', icon: 'fa-tint',          placeholder: '45' },
    { id: 'hdl',   name: 'HDL Cholesterol',   unit: 'mg/dL',  panel: 'hematological', icon: 'fa-heartbeat',     placeholder: '55' },
    { id: 'ldl',   name: 'LDL Cholesterol',   unit: 'mg/dL',  panel: 'hematological', icon: 'fa-heartbeat',     placeholder: '95' },
    { id: 'trig',  name: 'Triglycerides',     unit: 'mg/dL',  panel: 'hematological', icon: 'fa-vial',          placeholder: '90' },
    { id: 'egfr',  name: 'eGFR',              unit: 'mL/min', panel: 'renal',         icon: 'fa-kidneys',       placeholder: '100' },
    { id: 'crea',  name: 'Creatinine',        unit: 'mg/dL',  panel: 'renal',         icon: 'fa-flask',         placeholder: '0.9' }
];

function getBwRanges(sex) {
    const m = sex === 'male';
    return {
        alt:  { optimal: [0, 25],    normal: [25, 40],  elevated: [40, 80],  criticalAbove: 80,  direction: 'up' },
        ast:  { optimal: [0, 25],    normal: [25, 40],  elevated: [40, 80],  criticalAbove: 80,  direction: 'up' },
        tt:   { optimal: m ? [500,900] : [15,70], normal: m ? [300,500] : [10,15], elevated: m ? [0,300] : [0,10], criticalBelow: m ? 200 : 5, direction: 'down' },
        ft:   { optimal: m ? [15,25] : [1,5],  normal: m ? [9,15] : [0.5,1], elevated: m ? [0,9] : [0,0.5], criticalBelow: m ? 5 : 0.2, direction: 'down' },
        e2:   { optimal: m ? [20,35] : [30,400], normal: m ? [35,50] : [400,500], elevated: m ? [50,80] : [500,700], criticalAbove: m ? 80 : 700, direction: 'up' },
        prl:  { optimal: [2, 15],    normal: [15, 25],  elevated: [25, 50],  criticalAbove: 50,  direction: 'up' },
        hct:  { optimal: m ? [40,48] : [36,44], normal: m ? [48,52] : [44,48], elevated: m ? [52,55] : [48,52], criticalAbove: m ? 55 : 52, direction: 'up' },
        hdl:  { optimal: [55, 200],  normal: [40, 55],  elevated: [30, 40],  criticalBelow: 30, direction: 'down' },
        ldl:  { optimal: [0, 100],   normal: [100, 130], elevated: [130, 160], criticalAbove: 160, direction: 'up' },
        trig: { optimal: [0, 100],   normal: [100, 150], elevated: [150, 200], criticalAbove: 200, direction: 'up' },
        egfr: { optimal: [90, 200],  normal: [60, 90],  elevated: [30, 60],  criticalBelow: 30, direction: 'down' },
        crea: { optimal: [0.5, 1.2], normal: [1.2, 1.5], elevated: [1.5, 2.0], criticalAbove: 2.0, direction: 'up' }
    };
}

function classifyMarker(val, range) {
    if (isNaN(val) || val === '') return { tier: 'empty', label: '—' };
    val = parseFloat(val);
    if (range.direction === 'up') {
        if (val >= range.optimal[0] && val <= range.optimal[1]) return { tier: 'optimal', label: 'OPTIMAL' };
        if (val >= range.normal[0] && val <= range.normal[1]) return { tier: 'normal', label: 'NORMAL' };
        if (val >= range.elevated[0] && val <= range.elevated[1]) return { tier: 'elevated', label: 'ELEVATED' };
        if (val > (range.criticalAbove || Infinity)) return { tier: 'critical', label: 'CRITICAL' };
        return { tier: 'optimal', label: 'OPTIMAL' };
    } else {
        if (val >= range.optimal[0] && val <= range.optimal[1]) return { tier: 'optimal', label: 'OPTIMAL' };
        if (val >= range.normal[0] && val < range.optimal[0]) return { tier: 'normal', label: 'NORMAL' };
        if (val >= range.elevated[0] && val < range.normal[0]) return { tier: 'elevated', label: 'LOW' };
        if (val < (range.criticalBelow || -Infinity)) return { tier: 'critical', label: 'CRITICAL' };
        return { tier: 'optimal', label: 'OPTIMAL' };
    }
}

function loadBloodworkView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('bloodwork-nav-btn')) document.getElementById('bloodwork-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "BLOODWORK_LAB";

    const mount = document.getElementById('article-mount');
    const panels = { liver: 'HEPATIC PANEL', hormonal: 'HORMONAL PANEL', hematological: 'HEMATOLOGICAL PANEL', renal: 'RENAL PANEL' };
    const panelIcons = { liver: 'fa-disease', hormonal: 'fa-dna', hematological: 'fa-tint', renal: 'fa-flask' };
    let currentPanel = '';
    let markersHtml = '';
    const ranges = getBwRanges(bwSex);

    BW_MARKERS.forEach(m => {
        if (m.panel !== currentPanel) {
            currentPanel = m.panel;
            markersHtml += `<div class="bw-panel-header ${m.panel}"><i class="fas ${panelIcons[m.panel]}"></i>${panels[m.panel]}</div>`;
        }
        const r = ranges[m.id];
        const refStr = `Optimal: ${r.optimal[0]}-${r.optimal[1]}`;
        markersHtml += `
            <div class="bw-marker-card">
                <label>${m.name}</label>
                <div class="bw-input-row">
                    <input type="number" id="bw-${m.id}" placeholder="${m.placeholder}" step="any">
                    <span class="bw-unit">${m.unit}</span>
                </div>
                <div class="bw-ref-hint" id="bw-ref-${m.id}">${refStr} ${m.unit}</div>
            </div>
        `;
    });

    mount.innerHTML = `
        <div class="bloodwork-view">
            <div class="ai-header">
                <h2><span class="glitch" data-text="BLOODWORK_LAB">BLOODWORK_LAB</span></h2>
                <p>Input your lab panel values to receive instant clinical risk assessment, biomarker visualization, and pharmacological intervention protocols.</p>
            </div>

            <div class="bw-controls-bar" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 20px;">
                <div class="bw-sex-toggle" style="margin-bottom: 0;">
                    <button id="bw-sex-male" class="${bwSex === 'male' ? 'active' : ''}" onclick="window.setBwSex('male')">♂ MALE</button>
                    <button id="bw-sex-female" class="${bwSex === 'female' ? 'active' : ''}" onclick="window.setBwSex('female')">♀ FEMALE</button>
                </div>
                <div class="bw-presets" style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button class="cyber-btn" onclick="window.loadBwPreset('cycle')" style="font-size: 10px; padding: 6px 12px; border-color: #ff9d00; color: #ff9d00;" title="Load simulated on-cycle lab panel">
                        <i class="fas fa-bolt"></i> ON_CYCLE_SAMPLE
                    </button>
                    <button class="cyber-btn" onclick="window.loadBwPreset('healthy')" style="font-size: 10px; padding: 6px 12px; border-color: #00ffaa; color: #00ffaa;" title="Load healthy physiological baseline">
                        <i class="fas fa-shield-alt"></i> HEALTHY_SAMPLE
                    </button>
                    <button class="cyber-btn muted-btn" onclick="window.clearBwInputs()" style="font-size: 10px; padding: 6px 12px;" title="Reset all input fields">
                        <i class="fas fa-eraser"></i> CLEAR
                    </button>
                </div>
            </div>

            <div class="bloodwork-grid">
                ${markersHtml}
            </div>

            <div style="text-align: center; margin-bottom: 20px;">
                <button class="cyber-btn" onclick="analyzeBloodwork()" style="width: 260px; border-color: #ff3a5c; color: #ff3a5c; font-size: 13px; padding: 14px 20px;">
                    <i class="fas fa-microscope"></i>&nbsp; ANALYZE_PATHOLOGY
                </button>
            </div>

            <div id="bw-results"></div>
        </div>
    `;
}

window.loadBwPreset = function(type) {
    const cycleData = {
        alt: 86, ast: 74, tt: 2850, ft: 72, e2: 68,
        prl: 22, hct: 53.5, hdl: 26, ldl: 172, trig: 185,
        egfr: 78, crea: 1.45
    };
    const healthyData = {
        alt: 21, ast: 23, tt: 710, ft: 19.5, e2: 26,
        prl: 8.5, hct: 44.5, hdl: 58, ldl: 86, trig: 85,
        egfr: 108, crea: 0.92
    };
    const data = type === 'cycle' ? cycleData : healthyData;
    BW_MARKERS.forEach(m => {
        const input = document.getElementById('bw-' + m.id);
        if (input && data[m.id] !== undefined) {
            input.value = data[m.id];
        }
    });
    if (window.analyzeBloodwork) window.analyzeBloodwork();
};

window.clearBwInputs = function() {
    BW_MARKERS.forEach(m => {
        const input = document.getElementById('bw-' + m.id);
        if (input) input.value = '';
    });
    const resultsDiv = document.getElementById('bw-results');
    if (resultsDiv) resultsDiv.innerHTML = '';
};

window.printBloodworkReport = function() {
    window.print();
};

window.setBwSex = function(s) {
    bwSex = s;
    const mBtn = document.getElementById('bw-sex-male');
    const fBtn = document.getElementById('bw-sex-female');
    if (mBtn) mBtn.className = s === 'male' ? 'active' : '';
    if (fBtn) fBtn.className = s === 'female' ? 'active' : '';
    const ranges = getBwRanges(bwSex);
    BW_MARKERS.forEach(m => {
        const hintEl = document.getElementById('bw-ref-' + m.id);
        const r = ranges[m.id];
        if (hintEl && r) hintEl.innerText = `Optimal: ${r.optimal[0]}-${r.optimal[1]} ${m.unit}`;
    });
    const resultsDiv = document.getElementById('bw-results');
    if (resultsDiv && resultsDiv.innerHTML.trim() !== '' && window.analyzeBloodwork) {
        window.analyzeBloodwork();
    }
};

window.analyzeBloodwork = function() {
    const ranges = getBwRanges(bwSex);
    const results = [];
    let totalScore = 0;
    let filledCount = 0;

    BW_MARKERS.forEach(m => {
        const input = document.getElementById('bw-' + m.id);
        const val = input ? input.value.trim() : '';
        const range = ranges[m.id];
        const classification = classifyMarker(val, range);

        if (classification.tier !== 'empty') {
            filledCount++;
            const tierScore = { optimal: 100, normal: 75, elevated: 40, critical: 10 };
            totalScore += tierScore[classification.tier] || 0;
        }

        results.push({
            ...m,
            value: val,
            range: range,
            classification: classification
        });
    });

    if (filledCount === 0) {
        if (window.showNotify) showNotify("INPUT_ERROR: Enter at least one biomarker value.");
        return;
    }

    const avgScore = Math.round(totalScore / filledCount);
    const resultsDiv = document.getElementById('bw-results');

    // Determine overall tier
    let overallTier = 'optimal';
    let overallLabel = 'ALL SYSTEMS NOMINAL';
    if (avgScore < 85) { overallTier = 'normal'; overallLabel = 'WITHIN PARAMETERS'; }
    if (avgScore < 60) { overallTier = 'elevated'; overallLabel = 'ATTENTION REQUIRED'; }
    if (avgScore < 35) { overallTier = 'critical'; overallLabel = 'CRITICAL DEVIATION'; }

    // Build result cards
    const filledResults = results.filter(r => r.classification.tier !== 'empty');
    let cardsHtml = filledResults.map(r => {
        const t = r.classification.tier;
        const icons = { optimal: 'fa-check-circle', normal: 'fa-info-circle', elevated: 'fa-exclamation-triangle', critical: 'fa-radiation-alt' };
        const refStr = r.range.direction === 'up'
            ? `Ref: ${r.range.optimal[0]}-${r.range.optimal[1]} ${r.unit}`
            : `Ref: ${r.range.optimal[0]}-${r.range.optimal[1]} ${r.unit}`;
        return `
            <div class="bw-result-card">
                <div class="bw-rc-icon ${t}"><i class="fas ${icons[t]}"></i></div>
                <div class="bw-rc-body">
                    <div class="bw-rc-name">${r.name}</div>
                    <div class="bw-rc-value ${t}">${r.value} <span style="font-size: 12px; opacity: 0.6;">${r.unit}</span></div>
                    <div class="bw-rc-range">${refStr} — <span class="bw-risk-badge ${t}">${r.classification.label}</span></div>
                </div>
            </div>
        `;
    }).join('');

    // Build interventions
    const interventions = generateBloodworkReport(results);
    let interventionsHtml = interventions.map(i => `
        <div class="bw-intervention-card ${i.severity}">
            <h5><i class="fas ${i.icon}"></i> ${i.title}</h5>
            <p>${i.text}</p>
        </div>
    `).join('');

    // Stack context
    let stackCtx = '';
    if (typeof customStack !== 'undefined' && customStack.length > 0) {
        const names = customStack.map(c => c.name || c.compound).join(', ');
        stackCtx = `<div class="bw-intervention-card info"><h5><i class="fas fa-layer-group"></i> ACTIVE CYCLE CONTEXT</h5><p>Cross-referencing results against your active stack: <strong>${names}</strong>. Markers flagged may correlate with compound-specific side effect profiles.</p></div>`;
    }

    resultsDiv.innerHTML = `
        <div class="bw-results-panel">
            <div class="bw-summary-header">
                <div class="bw-summary-score tier-${overallTier}">
                    <div class="score-value">${avgScore}</div>
                    <div class="score-label">HEALTH</div>
                </div>
                <div class="bw-summary-info">
                    <h3 style="color: ${overallTier === 'optimal' ? '#00ffaa' : overallTier === 'normal' ? '#00f0ff' : overallTier === 'elevated' ? '#ff9d00' : '#ff3a5c'};">${overallLabel}</h3>
                    <p>${filledCount} biomarker${filledCount > 1 ? 's' : ''} analyzed. ${filledResults.filter(r => r.classification.tier === 'critical').length > 0 ? 'Critical deviations detected — immediate clinical review recommended.' : filledResults.filter(r => r.classification.tier === 'elevated').length > 0 ? 'Elevated markers detected — monitor and consider intervention protocols below.' : 'All submitted markers within acceptable physiological parameters.'}</p>
                </div>
            </div>

            <div class="bw-results-grid">
                ${cardsHtml}
            </div>

            <div class="bw-chart-container">
                <h4><i class="fas fa-chart-bar" style="color: var(--accent); margin-right: 8px;"></i>BIOMARKER DEVIATION MAP</h4>
                <canvas id="bw-chart"></canvas>
            </div>

            ${stackCtx}

            <div class="bw-interventions">
                <div class="bw-panel-header" style="margin-top: 0;"><i class="fas fa-notes-medical"></i>INTERVENTION PROTOCOLS</div>
                ${interventionsHtml.length > 0 ? interventionsHtml : '<div class="bw-intervention-card success"><h5><i class="fas fa-shield-alt"></i> NO INTERVENTIONS REQUIRED</h5><p>All submitted biomarkers are within optimal or acceptable reference ranges. Continue current protocol and retest in 8-12 weeks.</p></div>'}
            </div>

            <div style="text-align: center; margin-top: 20px; display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
                <button class="cyber-btn" onclick="saveBloodworkToVault()" style="border-color: #00ffaa; color: #00ffaa;">
                    <i class="fas fa-save"></i>&nbsp; SAVE_TO_VAULT
                </button>
                <button class="cyber-btn" onclick="window.printBloodworkReport()" style="border-color: #00f0ff; color: #00f0ff;">
                    <i class="fas fa-file-medical-alt"></i>&nbsp; PRINT_/_EXPORT_PDF
                </button>
            </div>
        </div>
    `;

    // Render chart
    setTimeout(() => renderBloodworkChart(filledResults), 100);
};

function renderBloodworkChart(results) {
    const canvas = document.getElementById('bw-chart');
    if (!canvas) return;

    const labels = results.map(r => r.name);
    const values = results.map(r => parseFloat(r.value));
    const ranges = getBwRanges(bwSex);

    // Normalize each value as % of optimal midpoint
    const normalizedValues = results.map(r => {
        const range = ranges[r.id];
        const optMid = (range.optimal[0] + range.optimal[1]) / 2;
        return optMid > 0 ? Math.round((parseFloat(r.value) / optMid) * 100) : 0;
    });

    const tierColors = results.map(r => {
        const t = r.classification.tier;
        if (t === 'optimal') return 'rgba(0, 255, 170, 0.7)';
        if (t === 'normal') return 'rgba(0, 240, 255, 0.7)';
        if (t === 'elevated') return 'rgba(255, 157, 0, 0.7)';
        return 'rgba(255, 58, 92, 0.8)';
    });

    const borderColors = results.map(r => {
        const t = r.classification.tier;
        if (t === 'optimal') return '#00ffaa';
        if (t === 'normal') return '#00f0ff';
        if (t === 'elevated') return '#ff9d00';
        return '#ff3a5c';
    });

    if (window._bwChart) window._bwChart.destroy();
    window._bwChart = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: '% of Optimal Midpoint',
                data: normalizedValues,
                backgroundColor: tierColors,
                borderColor: borderColors,
                borderWidth: 1,
                borderRadius: 3,
                barPercentage: 0.6
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(ctx) {
                            const r = results[ctx.dataIndex];
                            return `${r.value} ${r.unit} (${r.classification.label})`;
                        }
                    },
                    backgroundColor: 'rgba(6,8,10,0.95)',
                    titleColor: '#fff',
                    bodyColor: '#a1abb8',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.04)' },
                    ticks: { color: '#555', font: { family: 'JetBrains Mono, monospace', size: 10 } },
                    title: { display: true, text: '% OF OPTIMAL MIDPOINT', color: '#555', font: { family: 'JetBrains Mono, monospace', size: 9 } }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: '#888', font: { family: 'JetBrains Mono, monospace', size: 10 } }
                }
            },
            annotation: {
                annotations: {
                    optimalLine: {
                        type: 'line',
                        xMin: 100,
                        xMax: 100,
                        borderColor: 'rgba(0, 255, 170, 0.3)',
                        borderWidth: 1,
                        borderDash: [4, 4]
                    }
                }
            }
        }
    });
}

function generateBloodworkReport(results) {
    const interventions = [];
    const r = {};
    results.forEach(item => { r[item.id] = item; });

    // Hepatic analysis
    if (r.alt && r.alt.classification.tier === 'elevated' || r.ast && r.ast.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-exclamation-triangle',
            title: 'HEPATIC STRAIN DETECTED',
            text: 'Elevated liver transaminases indicate hepatocellular stress. If running C17-alpha alkylated orals (Dianabol, Anavar, Winstrol, Anadrol), consider: <strong>TUDCA 500mg/day + NAC 1200mg/day</strong>. Reduce oral dose or discontinue if ALT/AST exceed 3x upper limit. Retest in 4 weeks.'
        });
    }
    if (r.alt && r.alt.classification.tier === 'critical' || r.ast && r.ast.classification.tier === 'critical') {
        interventions.push({
            severity: 'danger',
            icon: 'fa-radiation-alt',
            title: 'SEVERE HEPATOTOXICITY WARNING',
            text: 'ALT/AST values indicate significant liver damage. <strong>Immediately discontinue all hepatotoxic compounds.</strong> Begin emergency protocol: TUDCA 1000mg/day, NAC 2400mg/day, Milk Thistle 600mg/day. Seek medical evaluation within 48 hours. Monitor for jaundice, dark urine, or right upper quadrant pain.'
        });
    }

    // Estradiol
    if (r.e2 && r.e2.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-venus-mars',
            title: 'ELEVATED ESTRADIOL — AROMATASE ACTIVITY',
            text: 'Elevated E2 suggests excessive aromatization of testosterone to estradiol. Consider: <strong>Anastrozole 0.25-0.5mg EOD</strong> or <strong>Aromasin (Exemestane) 12.5mg EOD</strong>. Monitor for estrogen crash symptoms (joint pain, mood swings, low libido). Retest E2 in 2-3 weeks after dose adjustment.'
        });
    }
    if (r.e2 && r.e2.classification.tier === 'critical') {
        interventions.push({
            severity: 'danger',
            icon: 'fa-venus-mars',
            title: 'CRITICAL ESTRADIOL — GYNECOMASTIA RISK',
            text: 'E2 is critically elevated. High risk of gynecomastia, water retention, and mood disturbance. <strong>Aromasin 25mg EOD for 7 days</strong>, then reduce to 12.5mg EOD. If gyno symptoms present, add <strong>Raloxifene 60mg/day</strong> or <strong>Nolvadex 20mg/day</strong>. Urgent bloodwork retest in 10 days.'
        });
    }

    // Hematocrit
    if (r.hct && r.hct.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-tint',
            title: 'ELEVATED HEMATOCRIT — POLYCYTHEMIA RISK',
            text: 'Elevated HCT increases blood viscosity and cardiovascular risk. Consider: <strong>Therapeutic phlebotomy (blood donation)</strong>, <strong>Naringin 500mg/day</strong> (natural HCT reducer), increase daily water intake to 5L+, and add <strong>Baby Aspirin 81mg/day</strong> for antiplatelet protection. Common with high-dose Testosterone, EQ, and Tren.'
        });
    }
    if (r.hct && r.hct.classification.tier === 'critical') {
        interventions.push({
            severity: 'danger',
            icon: 'fa-tint',
            title: 'CRITICAL HEMATOCRIT — STROKE/CLOT RISK',
            text: '<strong>HCT above 55% significantly increases risk of stroke, DVT, and pulmonary embolism.</strong> Immediate therapeutic phlebotomy recommended (500mL). Reduce testosterone dose by 30-50%. Add Naringin 1000mg/day. Hydrate aggressively. Consult a hematologist if HCT remains above 54% after intervention.'
        });
    }

    // HDL
    if (r.hdl && r.hdl.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-heartbeat',
            title: 'LOW HDL — CARDIOVASCULAR RISK',
            text: 'Suppressed HDL is common with oral AAS and Trenbolone. Protocol: <strong>Citrus Bergamot 1000mg/day</strong>, <strong>Omega-3 Fish Oil 4g/day</strong>, <strong>Cardarine (GW-501516) 10mg/day</strong> for lipid restoration. Increase cardiovascular exercise to 150+ min/week. Avoid saturated fat excess.'
        });
    }
    if (r.hdl && r.hdl.classification.tier === 'critical') {
        interventions.push({
            severity: 'danger',
            icon: 'fa-heartbeat',
            title: 'CRITICALLY LOW HDL — ATHEROGENIC RISK',
            text: 'HDL below 30 mg/dL represents severe cardiovascular risk. <strong>Discontinue oral AAS immediately.</strong> Begin aggressive lipid recovery: Citrus Bergamot 1500mg/day, Niacin 500mg/day (flush form), Omega-3 4g/day. Add 200+ min/week LISS cardio. Retest lipids in 6 weeks.'
        });
    }

    // LDL
    if (r.ldl && r.ldl.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-heartbeat',
            title: 'ELEVATED LDL — LIPID MANAGEMENT',
            text: 'Elevated LDL increases atherogenic plaque risk. Consider: <strong>Citrus Bergamot 1000mg/day</strong>, reduce dietary saturated fat, increase soluble fiber (oats, psyllium husk 10g/day). If persistent, discuss statin therapy with physician.'
        });
    }

    // Triglycerides
    if (r.trig && r.trig.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-vial',
            title: 'ELEVATED TRIGLYCERIDES',
            text: 'High triglycerides often correlate with insulin resistance and excess simple carbohydrate intake. Reduce sugar/refined carbs, add <strong>Omega-3 Fish Oil 3-4g/day</strong>, and increase fasted cardio. Avoid alcohol. If on a bulk, consider transitioning to a cleaner caloric surplus.'
        });
    }

    // Prolactin
    if (r.prl && r.prl.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-brain',
            title: 'ELEVATED PROLACTIN — DOPAMINE SUPPRESSION',
            text: 'Elevated prolactin is common with 19-nor compounds (Nandrolone, Trenbolone). Consider: <strong>P5P (Pyridoxal-5-Phosphate) 100-200mg/day</strong> as first-line, or <strong>Cabergoline 0.25mg 2x/week</strong> for moderate-severe elevation. Vitamin E 400 IU/day may also help. Monitor for sexual dysfunction and galactorrhea.'
        });
    }
    if (r.prl && r.prl.classification.tier === 'critical') {
        interventions.push({
            severity: 'danger',
            icon: 'fa-brain',
            title: 'CRITICAL PROLACTIN — PROLACTINOMA SCREENING',
            text: 'Prolactin above 50 ng/mL requires medical evaluation to rule out prolactinoma (pituitary adenoma). <strong>Cabergoline 0.5mg 2x/week</strong>. If not on 19-nor compounds, MRI of the pituitary is recommended. Discontinue Trenbolone/Deca if applicable.'
        });
    }

    // Testosterone
    if (r.tt && r.tt.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-mars',
            title: 'LOW TESTOSTERONE',
            text: bwSex === 'male' ? 'Total testosterone below 300 ng/dL indicates hypogonadism. If natural, consult an endocrinologist for TRT evaluation. Optimize: sleep 7-9h, zinc 30mg/day, Vitamin D3 5000 IU/day, reduce body fat below 20%, minimize alcohol and stress.' : 'Low testosterone may affect libido, energy, and bone density. Consult an endocrinologist for evaluation.'
        });
    }

    // Renal
    if (r.egfr && r.egfr.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-flask',
            title: 'REDUCED eGFR — RENAL STRESS',
            text: 'eGFR between 30-60 indicates moderate kidney function impairment. Increase hydration to 4-5L/day, reduce NSAID use, moderate protein intake if excessively high (>3g/kg). Avoid nephrotoxic compounds. Retest in 4-6 weeks.'
        });
    }
    if (r.crea && r.crea.classification.tier === 'elevated') {
        interventions.push({
            severity: 'warn',
            icon: 'fa-flask',
            title: 'ELEVATED CREATININE',
            text: 'Elevated creatinine may indicate renal stress OR high muscle mass / creatine supplementation (false positive). If supplementing creatine, discontinue for 7 days and retest. If still elevated, reduce protein intake and consult nephrologist. Maintain hydration above 4L/day.'
        });
    }

    return interventions;
}

window.saveBloodworkToVault = async function() {
    const snapshot = { markers: {} };
    const ranges = getBwRanges(bwSex);
    const chips = [];
    BW_MARKERS.forEach(m => {
        const input = document.getElementById('bw-' + m.id);
        if (input && input.value.trim()) {
            const val = parseFloat(input.value);
            const cls = classifyMarker(val, ranges[m.id]);
            snapshot.markers[m.id] = { value: val, unit: m.unit, name: m.name, tier: cls.tier, label: cls.label };
            chips.push(`<span class="vault-chip tier-${cls.tier}">${escapeHtml(m.name)}: <strong>${val} ${escapeHtml(m.unit)}</strong> (${cls.label})</span>`);
        }
    });

    if (Object.keys(snapshot.markers).length === 0) {
        showNotify("No biomarker data to save.", 'warning');
        return;
    }

    const userKey = (currentUser && currentUser.username) ? currentUser.username : 'guest';
    const bwKey = 'eclipse_bloodwork_' + userKey;
    const history = safeJsonParse(localStorage.getItem(bwKey), []);
    const nowIso = new Date().toISOString();
    const entry = {
        id: 'bw_' + Date.now(),
        title: `BLOODWORK_PANEL (${bwSex.toUpperCase()}) // ${nowIso.slice(0,10)}`,
        timestamp: nowIso,
        type: 'BLOODWORK',
        sex: bwSex,
        content: `<div class="vault-chips-wrap">${chips.join(' ')}</div>`,
        ...snapshot
    };
    history.push(entry);
    localStorage.setItem(bwKey, JSON.stringify(history));

    const ok = await saveVaultRecord(entry);
    if (ok) showNotify("BLOODWORK_SNAPSHOT saved to Research Vault.", 'success');
};

function loadPathologyView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('pathology-nav-btn')) document.getElementById('pathology-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "PATHOLOGY SOLVER";

    const mount = document.getElementById('article-mount');
    const quickSymptoms = ['Muscle Growth', 'Fat Loss', 'Anxiety', 'Focus', 'Healing', 'Blood Pressure', 'Hair Loss', 'Libido'];

    mount.innerHTML = `
        <div class="pathology-view">
            <div class="ai-header">
                <h2><span class="glitch" data-text="PATHOLOGY SOLVER">PATHOLOGY SOLVER</span></h2>
                <p>Input a symptom, disorder, or physiological target to query the central pharmacology databank for identified compounds.</p>
                <div class="ai-prompt-chips">
                    ${quickSymptoms.map(s => `<button class="ai-chip-btn" onclick="document.getElementById('pathologyInput').value='${s}'; solvePathology();">${s}</button>`).join('')}
                </div>
            </div>
            
            <div class="search-container" style="max-width: 600px; margin: 20px auto; position: relative;">
                <input type="text" id="pathologyInput" placeholder="Enter problem (e.g. anxiety, hair loss, fat loss, insomnia)..." 
                       style="width: 100%; padding: 15px 20px; background: rgba(0,0,0,0.5); border: 1px solid var(--border); color: #fff; font-family: var(--font-m); border-radius: 4px;">
                <button class="cyber-btn" onclick="solvePathology()" style="display: block; margin: 15px auto; width: 200px; border-color: #ff9d00; color: #ff9d00;">DIAGNOSE_PHARMA</button>
            </div>

            <div id="pathology-results" class="pathology-results-grid"></div>
        </div>
    `;

    setTimeout(() => {
        const input = document.getElementById('pathologyInput');
        if (input) {
            if (window.innerWidth > 768) input.focus();
            input.addEventListener('keypress', (e) => { if(e.key === 'Enter') solvePathology(); });
        }
    }, 100);
}

window.solvePathology = function() {
    const rawInput = document.getElementById('pathologyInput').value.toLowerCase().trim();
    const resultGrid = document.getElementById('pathology-results');
    
    if (!rawInput) return;

    // Smart Synonym Mapping
    const SYNONYMS = {
        'shredded': ['fat loss', 'cutting', 'lean', 'subcutaneous', 'ripped'],
        'ripped': ['fat loss', 'cutting', 'lean', 'abs'],
        'lean': ['fat loss', 'cutting', 'anavar', 'winstrol'],
        'huge': ['muscle growth', 'hypertrophy', 'size', 'mass', 'bulking'],
        'massive': ['muscle growth', 'mass', 'bulking'],
        'gains': ['muscle growth', 'hypertrophy', 'mass'],
        'chill': ['anxiety', 'relaxation', 'calm', 'panic'],
        'relax': ['anxiety', 'calm', 'sedation'],
        'panic': ['anxiety', 'alprazolam', 'benzodiazepines'],
        'scared': ['anxiety', 'panic', 'fear', 'alprazolam'],
        'paranoid': ['anxiety', 'panic', 'fear', 'alprazolam'],
        'fear': ['anxiety', 'panic', 'fear'],
        'worried': ['anxiety', 'panic'],
        'fun': ['recreational', 'euphoria', 'mdma', 'cocaine', 'lsd', 'alcohol', 'ghb', 'party'],
        'party': ['recreational', 'euphoria', 'mdma', 'cocaine', 'alcohol', 'stimulant'],
        'rave': ['mdma', 'ecstasy', 'ketamine', 'lsd', 'stimulant'],
        'spiritual': ['psychedelics', 'dmt', 'psilocybin', 'lsd', 'ibogaine', 'mystical', 'ayahuasca'],
        'spirit': ['dmt', 'mystical', 'ego death', 'meo_dmt'],
        'mystical': ['dmt', 'psilocybin', 'meo_dmt', 'psychedelics'],
        'ego death': ['meo_dmt', 'dmt', '5-meo-dmt', 'lsd'],
        'stress': ['anxiety', 'cortisol'],
        'study': ['cognitive enhancement', 'focus', 'concentration', 'modafinil', 'nootropic'],
        'focus': ['cognitive enhancement', 'concentration', 'nootropic'],
        'brain': ['cognitive enhancement', 'neuroprotection', 'nootropic'],
        'smart': ['cognitive enhancement', 'nootropic'],
        'exam': ['cognitive enhancement', 'focus', 'modafinil'],
        'tired': ['insomnia', 'sleep induction', 'sedation'],
        'night': ['sleep induction', 'insomnia'],
        'sleep': ['insomnia', 'sedation', 'sleep induction'],
        'sex': ['libido', 'erectile dysfunction', 'tadalafil', 'sildenafil', 'melanotan', 'pt141', 'cabergoline'],
        'boner': ['erective dysfunction', 'tadalafil', 'sildenafil', 'vardenafil', 'avanafil'],
        'erection': ['tadalafil', 'sildenafil', 'vardenafil', 'pt141'],
        'libido': ['pt141', 'cabergoline', 'testosterone', 'melanotan', 'sex drive'],
        'drive': ['libido', 'pt141', 'testosterone', 'sex drive'],
        'refractory': ['cabergoline', 'refractory period', 'dopamine'],
        'hair': ['hair loss', 'finasteride', 'dutasteride'],
        'skin': ['pigmentation', 'tanning', 'melanotan'],
        'heart': ['cardiovascular', 'blood pressure', 'telmisartan'],
        'bp': ['blood pressure', 'telmisartan', 'hypertension'],
        'stamina': ['endurance', 'cardio', 'performance'],
        'roids': ['anabolic', 'steroids', 'androgens', 'aas', 'juice', 'testosterone'],
        'juice': ['anabolic', 'steroids', 'aas', 'gear', 'roids'],
        'gear': ['anabolic', 'steroids', 'aas', 'gear', 'roids', 'performance'],
        'sauce': ['anabolic', 'steroids', 'aas', 'gear'],
        'gas': ['anabolic', 'steroids', 'androgens', 'performance'],
        'strength': ['anabolic', 'power', 'performance', 'testosterone', 'anadrol', 'trenbolone'],
        'vascular': ['tadalafil', 'veins', 'blood flow', 'masteron', 'winstrol', 'equipoise'],
        'veins': ['tadalafil', 'vascular', 'blood flow', 'equipoise'],
        'dry': ['winstrol', 'anavar', 'masteron', 'trenbolone', 'dryness', 'hardening'],
        'hard': ['winstrol', 'masteron', 'muscle hardness', 'hardening'],
        'hardness': ['winstrol', 'masteron', 'muscle hardness'],
        'energy': ['stimulant', 'focus', 'amphetamine', 'caffeine'],
        'sad': ['antidepressants', 'depression', 'fluoxetine', 'sertraline', 'mood'],
        'depressed': ['antidepressants', 'depression', 'mood'],
        'longevity': ['longevity', 'anti-aging', 'nad+', 'mots-c'],
        'aging': ['anti-aging', 'nad+', 'mots-c', 'longevity'],
        'healing': ['healing', 'tb-500', 'tb4', 'growth factors', 'peptides'],
        'recovery': ['healing', 'tb-500', 'growth factors'],
        'pain': ['opioids', 'analgesic', 'morphine', 'codeine', 'oxycodone'],
        'hurt': ['pain', 'analgesic', 'morphine']
    };

    resultGrid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; color: var(--accent); padding: 50px;">Running Neural-Pharma Matcher for "${rawInput}"...</div>`;

    setTimeout(() => {
        // Expand search terms based on synonyms
        let searchTerms = [rawInput];
        if (SYNONYMS[rawInput]) {
            searchTerms = [...searchTerms, ...SYNONYMS[rawInput]];
        }

        const scores = WIKI_DATA.map(item => {
            let score = 0;
            const itemText = [
                item.name,
                item.primaryUses,
                item.overview,
                item.mechanism,
                item.benefits,
                item.esters || ''
            ].join(' ').toLowerCase();

            searchTerms.forEach(term => {
                if (item.name.toLowerCase().includes(term)) score += 50; 
                if (item.primaryUses.toLowerCase().includes(term)) score += 30;
                if (item.benefits && item.benefits.toLowerCase().includes(term)) score += 20;
                if (itemText.includes(term)) score += 5;
            });

            return { item, score };
        }).filter(res => res.score > 0)
          .sort((a, b) => b.score - a.score);

        if (scores.length === 0) {
            resultGrid.innerHTML = `<div class="warning-msg" style="grid-column: 1/-1;">[!] INTELLIGENT MATCH FAILURE: No compounds in the current databank map to "${rawInput}". Try terms like "mass," "shredded," "focus," or "anxiety."</div>`;
        } else {
            resultGrid.innerHTML = '';
            scores.forEach(({ item, score }) => {
                const card = document.createElement('div');
                card.className = 'pathology-card';
                card.style = `
                    background: rgba(10,12,15,0.8);
                    border: 1px solid var(--border);
                    padding: 20px;
                    border-radius: 4px;
                    cursor: pointer;
                    transition: all 0.2s;
                    border-left: 4px solid ${score > 50 ? '#ff9d00' : 'var(--border2)'};
                    position: relative;
                `;
                
                // Add a "Relevance" indicator
                const relevance = score > 60 ? 'HIGH MATCH' : 'RELEVANT';
                const relColor = score > 60 ? '#ff9d00' : 'var(--text-muted)';
                
                card.innerHTML = `
                    <div style="font-size: 9px; color: ${relColor}; letter-spacing: 1px; margin-bottom: 4px; font-weight: bold;">${relevance} (PROB: ${score}%)</div>
                    <div style="font-weight: bold; color: var(--accent2); margin-bottom: 8px; font-family: var(--font-s); font-size: 16px;">${item.name}</div>
                    <div style="font-size: 11px; color: var(--text-muted); margin-bottom: 12px; font-family: var(--font-m);">${item.type.toUpperCase()}</div>
                    <div style="font-size: 13px; line-height: 1.4; color: var(--text); font-family: var(--font-m);">${item.primaryUses.substring(0, 120)}${item.primaryUses.length > 120 ? '...' : ''}</div>
                `;
                card.onclick = () => loadArticle(item.id);
                card.onmouseover = () => card.style.borderColor = 'var(--accent)';
                card.onmouseout = () => card.style.borderColor = 'var(--border)';
                resultGrid.appendChild(card);
            });
        }
    }, 400);
}

// Quick Finder View
let finderStep = 1;
let finderData = { goal: '', risk: '', exp: '' };

function loadQuickFinderView() {
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    finderStep = 1;
    finderData = { goal: '', risk: '', exp: '' };
    
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('finder-nav-btn')) document.getElementById('finder-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "QUICK FINDER";

    renderFinderStep();
}

function renderFinderStep() {
    const mount = document.getElementById('article-mount');
    mount.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.className = 'finder-wrapper';

    // 1. Progress Track
    const track = `
        <div class="finder-progress-track">
            <div class="progress-step ${finderStep >= 1 ? 'active' : ''} ${finderStep > 1 ? 'completed' : ''}">01</div>
            <div class="progress-step ${finderStep >= 2 ? 'active' : ''} ${finderStep > 2 ? 'completed' : ''}">02</div>
            <div class="progress-step ${finderStep >= 3 ? 'active' : ''}">03</div>
        </div>
    `;

    let content = '';
    
    if (finderStep === 1) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">DIAGNOSTIC_GOAL</h1>
                <p>Select the primary physiological objective for this simulation.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setFinderData('goal', 'muscle')">
                    <span class="icon">🧬</span>
                    <h3>HYPERTROPHY</h3>
                    <p>Maximum muscle tissue accumulation and nitrogen retention.</p>
                </div>
                <div class="finder-card" onclick="setFinderData('goal', 'shred')">
                    <span class="icon">🔪</span>
                    <h3>LEAN_DEFINITION</h3>
                    <p>Subcutaneous water removal and lipid oxidation protocols.</p>
                </div>
                <div class="finder-card" onclick="setFinderData('goal', 'mental')">
                    <span class="icon">🧠</span>
                    <h3>NEURAL_DRIVE</h3>
                    <p>Cognitive enhancement, wakefulness, and synaptic focus.</p>
                </div>
                <div class="finder-card" onclick="setFinderData('goal', 'relief')">
                    <span class="icon">🛡️</span>
                    <h3>HOMEOSTASIS</h3>
                    <p>Anxiety relief, CNS suppression, and neural recovery.</p>
                </div>
            </div>
        `;
    } else if (finderStep === 2) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">RISK_TOLERANCE</h1>
                <p>Define the acceptable toxicity threshold for this protocol.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setFinderData('risk', 'low')">
                    <span class="icon" style="color: #00ffaa;">🟢</span>
                    <h3 style="color: #00ffaa;">LOW_STRAIN</h3>
                    <p>Focus on long-term health markers and harm reduction.</p>
                </div>
                <div class="finder-card" onclick="setFinderData('risk', 'mid')">
                    <span class="icon" style="color: #ff9d00;">🟡</span>
                    <h3 style="color: #ff9d00;">BALANCED</h3>
                    <p>Standard performance optimization with manageable risks.</p>
                </div>
                <div class="finder-card" onclick="setFinderData('risk', 'high')">
                    <span class="icon" style="color: #ff3a5c;">🔴</span>
                    <h3 style="color: #ff3a5c;">MAX_EFFICACY</h3>
                    <p>High physiological load. Aggressive research results required.</p>
                </div>
            </div>
        `;
    } else if (finderStep === 3) {
        const result = calculateFinderResult();
        const item = WIKI_DATA.find(x => x.id === result.id);
        
        if (!item) {
            content = `
                ${track}
                <div class="ai-header" style="text-align: center;">
                    <h1 class="glitch-large" style="color: var(--red);">DATA_ERROR</h1>
                    <p>The diagnostic engine encountered a fragment mismatch.</p>
                </div>
                <button class="cyber-btn" onclick="loadQuickFinderView()" style="margin-top: 30px;">REBOOT_FINDER</button>
            `;
        } else {
            content = `
                ${track}
                <div class="diagnosis-result-wrap">
                    <div class="ai-header" style="text-align: center; margin-bottom: 30px;">
                        <span class="cyber-badge">ANALYSIS_IDENTIFIED</span>
                        <h1 class="glitch-large" style="color: #00ffaa;">OPTIMAL_MATCH</h1>
                    </div>
                    
                    <div class="result-card glass-card" style="padding: 40px; text-align: center; border: 1px solid var(--accent); position: relative; cursor: pointer;" onclick="loadArticle('${item.id}')">
                        <div class="scan-line"></div>
                        <h2 style="font-family: 'Orbitron', monospace; font-size: 2.5rem; margin-bottom: 15px; color: #fff; text-shadow: 0 0 20px rgba(0,240,255,0.4);">${item.name}</h2>
                        <p style="color: var(--muted); font-size: 0.9rem; max-width: 400px; margin: 0 auto 25px;">${item.overview.substring(0, 120)}...</p>
                        <div class="cyber-btn" style="width: auto; padding: 10px 30px; border-color: #00ffaa; color: #00ffaa;">INITIALIZE_FULL_DOSSIER</div>
                    </div>
                    
                    <div style="text-align: center; margin-top: 30px;">
                        <button class="cyber-btn" onclick="loadQuickFinderView()" style="width: auto; opacity: 0.6;">NEW_SIMULATION</button>
                    </div>
                </div>
            `;
        }
    }

    wrapper.innerHTML = content;
    mount.appendChild(wrapper);
}

window.setFinderData = function(key, val) {
    finderData[key] = val;
    
    // Add scanning overlay for effect
    const overlay = document.createElement('div');
    overlay.className = 'scanning-overlay';
    overlay.innerHTML = `
        <div class="scan-line"></div>
        <div style="font-family: 'Orbitron', monospace; color: var(--accent); letter-spacing: 5px; margin-top: 20px; animation: blinker 0.5s infinite;">CALIBRATING_BIOMETRICS...</div>
    `;
    document.body.appendChild(overlay);

    setTimeout(() => {
        overlay.remove();
        finderStep++;
        renderFinderStep();
    }, 1200);
}

function calculateFinderResult() {
    const g = finderData.goal;
    const r = finderData.risk;

    if (g === 'muscle') {
        if (r === 'low') return { id: 'testosterone_enanthate' };
        if (r === 'mid') return { id: 'nandrolone_decanoate' };
        return { id: 'trenbolone_acetate' };
    }
    if (g === 'shred') {
        if (r === 'low') return { id: 'oxandrolone' };
        if (r === 'mid') return { id: 'stanozolol' };
        return { id: 'clenbuterol' };
    }
    if (g === 'mental') {
        if (r === 'low') return { id: 'caffeine' };
        if (r === 'mid') return { id: 'modafinil' };
        return { id: 'adderall' };
    }
    if (g === 'relief') {
        if (r === 'low') return { id: 'phenibut' };
        if (r === 'mid') return { id: 'alprazolam' };
        return { id: 'barbiturates' };
    }
    if (g === 'fun') {
        if (r === 'low') return { id: 'hashish' };
        if (r === 'mid') return { id: 'mdma' };
        return { id: 'lsd' };
    }
    return { id: 'testosterone_enanthate' };
}

// PCT Clearance Calculator
const HALF_LIVES = {
    'testosterone_enanthate': 7.5,
    'testosterone_cypionate': 8,
    'testosterone_propionate': 2,
    'nandrolone_decanoate': 15,
    'trenbolone_acetate': 1,
    'trenbolone_enanthate': 8,
    'boldenone_undecylenate': 15,
    'primobolan_enanthate': 10,
    'masteron_propionate': 2,
    'masteron_enanthate': 8,
    'sustanon_250': 15 // Mixed, usually based on longest ester
};

function loadPCTView() {
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('pct-nav-btn')) document.getElementById('pct-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "PCT CALCULATOR";

    const mount = document.getElementById('article-mount');
    
    mount.innerHTML = `
        <div class="pct-view">
            <div class="ai-header">
                <h2><span class="glitch" data-text="CLEARANCE CALCULATOR">CLEARANCE CALCULATOR</span></h2>
                <p>Calculate metabolic half-life to determine the precise window for HPTA recovery initialization.</p>
            </div>
            
            <div class="generator-form">
                <div class="form-group" style="grid-column: 1 / -1;">
                    <label>Select Last Compound Used</label>
                    <select id="pct-compound" style="background: rgba(0,0,0,0.5); color: #fff; width: 100%; padding: 10px; border: 1px solid var(--border);">
                        <option value="testosterone_enanthate">Testosterone Enanthate (7.5 days)</option>
                        <option value="testosterone_cypionate">Testosterone Cypionate (8 days)</option>
                        <option value="testosterone_propionate">Testosterone Propionate (2 days)</option>
                        <option value="nandrolone_decanoate">Nandrolone Decanoate / Deca (15 days)</option>
                        <option value="trenbolone_acetate">Trenbolone Acetate (1 day)</option>
                        <option value="trenbolone_enanthate">Trenbolone Enanthate (8 days)</option>
                        <option value="boldenone_undecylenate">Boldenone / Equipoise (15 days)</option>
                        <option value="primobolan_enanthate">Primobolan Enanthate (10 days)</option>
                        <option value="masteron_propionate">Masteron Propionate (2 days)</option>
                        <option value="sustanon_250">Sustanon 250 (15 days)</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Last Dose (mg)</label>
                    <input type="number" id="pct-dose" placeholder="e.g. 250">
                </div>
                <div class="form-group">
                    <label>Date of Last Injection</label>
                    <input type="date" id="pct-date">
                </div>
                <button class="cyber-btn" onclick="calculatePCT()" style="grid-column: 1 / -1; border-color: #ff3a5c; color: #ff3a5c; margin-top:10px;">ANALYZE_CLEARANCE</button>
            </div>

            <div id="pct-result" class="pct-result-display" style="display: none; margin-top: 30px; padding: 25px; border: 1px solid var(--red); background: rgba(255,58,92,0.05); border-radius: 8px;">
            </div>
        </div>
    `;

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('pct-date').value = today;
}

let pctChartInstance = null;

window.calculatePCT = function() {
    const compound = document.getElementById('pct-compound').value;
    const dose = parseFloat(document.getElementById('pct-dose').value);
    const dateStr = document.getElementById('pct-date').value;
    const resultDiv = document.getElementById('pct-result');

    if (!dose || !dateStr) {
        showNotify("Please enter dose and date.", 'warning');
        return;
    }

    const hl = HALF_LIVES[compound] || 7;
    const lastDate = new Date(dateStr);
    const daysToClearance = Math.ceil(hl * 4.5);
    const clearanceDate = new Date(lastDate);
    clearanceDate.setDate(lastDate.getDate() + daysToClearance);

    const threshold50 = new Date(lastDate);
    threshold50.setDate(lastDate.getDate() + Math.ceil(hl));

    const totalPlotDays = Math.min(120, Math.max(21, daysToClearance + 14));
    const labels = [];
    const residualData = [];
    const targetData = [];
    const fivePct = dose * 0.05;

    for (let d = 0; d <= totalPlotDays; d++) {
        labels.push(`Day ${d}`);
        const rem = dose * Math.pow(0.5, d / hl);
        residualData.push(Math.round(rem * 10) / 10);
        targetData.push(Math.round(fivePct * 10) / 10);
    }

    resultDiv.style.display = 'block';
    resultDiv.innerHTML = `
        <h3 style="color: #ff3a5c; border-bottom: 1px solid rgba(255,58,92,0.35); padding-bottom: 10px; margin-bottom: 15px;">CLEARANCE DIAGNOSTIC</h3>
        <div class="pct-stats-row">
            <div class="pct-stat-box"><span>HALF-LIFE</span><strong>${hl} days</strong></div>
            <div class="pct-stat-box"><span>SATURATION DOSE</span><strong>${dose} mg</strong></div>
            <div class="pct-stat-box"><span>50% DROP</span><strong>${threshold50.toDateString().slice(4)}</strong></div>
            <div class="pct-stat-box"><span>SERM WINDOW (4.5×t½)</span><strong>+${daysToClearance} days</strong></div>
        </div>
        
        <div style="background: rgba(255,255,255,0.04); padding: 15px; border-radius: 6px; border-left: 4px solid #ff3a5c; margin: 16px 0;">
            <p style="color: #ff3a5c; font-weight: bold; font-size: 12px; letter-spacing: 1px; margin-bottom: 4px;">ESTIMATED PCT START DATE:</p>
            <p style="font-size: 22px; color: #fff; font-family: var(--font-m); margin: 0;">${clearanceDate.toDateString().toUpperCase()}</p>
            <p style="font-size: 11px; color: var(--muted); margin-top: 6px;">* Represents ~95% ester clearance (&le; ${fivePct.toFixed(1)} mg residual). Initializing SERMs before exogenous clearance blunts LH/FSH recovery.</p>
        </div>

        <div style="position: relative; height: 220px; width: 100%; margin: 16px 0; background: rgba(0,0,0,0.3); padding: 12px; border-radius: 6px; border: 1px solid var(--border);">
            <canvas id="pctDecayChart"></canvas>
        </div>

        <div style="margin-top: 15px; font-size: 13px; line-height: 1.6; color: #a1abb8;">
            <p><strong>Clinical Note:</strong> Long esters (Decanoate, Undecylenate) exhibit prolonged adipose release kinetics. Verify suppressed serum testosterone &lt; 250 ng/dL via Bloodwork Lab before commencing Tamoxifen/Enclomiphene.</p>
        </div>
    `;

    const canvas = document.getElementById('pctDecayChart');
    if (canvas && typeof Chart !== 'undefined') {
        if (pctChartInstance) pctChartInstance.destroy();
        pctChartInstance = new Chart(canvas, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Remaining Ester Load (mg)',
                        data: residualData,
                        borderColor: '#ff3a5c',
                        backgroundColor: 'rgba(255, 58, 92, 0.16)',
                        borderWidth: 2,
                        pointRadius: 0,
                        fill: true,
                        tension: 0.35
                    },
                    {
                        label: 'PCT Threshold (5% Residual)',
                        data: targetData,
                        borderColor: '#00ffaa',
                        borderWidth: 1.5,
                        borderDash: [5, 4],
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { labels: { color: '#a1abb8', font: { family: 'JetBrains Mono', size: 10 } } },
                    tooltip: {
                        backgroundColor: 'rgba(6,8,10,0.92)',
                        titleColor: '#ff3a5c',
                        bodyColor: '#fff'
                    }
                },
                scales: {
                    x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#888', maxTicksLimit: 10 } },
                    y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#888' } }
                }
            }
        });
    }
};

// ==========================================
// RECONSTITUTION & SYRINGE VISUALIZER LAB
// ==========================================
const RECON_PRESETS = [
    { id: 'bpc157',      label: 'BPC-157 (5mg)',      vialAmount: 5,    vialUnit: 'mg', waterMl: 2.0, doseVal: 250, doseUnit: 'mcg', syringeMl: 1.0 },
    { id: 'tb500',       label: 'TB-500 (5mg)',       vialAmount: 5,    vialUnit: 'mg', waterMl: 2.0, doseVal: 2500,doseUnit: 'mcg', syringeMl: 1.0 },
    { id: 'semaglutide', label: 'Semaglutide (5mg)',  vialAmount: 5,    vialUnit: 'mg', waterMl: 2.0, doseVal: 250, doseUnit: 'mcg', syringeMl: 0.5 },
    { id: 'somatropin',  label: 'HGH (10 IU)',        vialAmount: 10,   vialUnit: 'IU', waterMl: 1.0, doseVal: 2,   doseUnit: 'IU',  syringeMl: 1.0 },
    { id: 'hcg',         label: 'HCG (5000 IU)',      vialAmount: 5000, vialUnit: 'IU', waterMl: 5.0, doseVal: 250, doseUnit: 'IU',  syringeMl: 1.0 },
    { id: 'testosterone_enanthate', label: 'Test E (250mg/mL)', vialAmount: 2500, vialUnit: 'mg', waterMl: 10.0, doseVal: 125, doseUnit: 'mg', syringeMl: 1.0 }
];

window.loadReconView = function(presetId) {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if (document.getElementById('recon-nav-btn')) document.getElementById('recon-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "RECON_&_SYRINGE_LAB";

    const preset = RECON_PRESETS.find(p => p.id === presetId) || RECON_PRESETS[0];
    const mount = document.getElementById('article-mount');

    mount.innerHTML = `
        <div class="recon-view">
            <div class="ai-header">
                <h2><span class="glitch" data-text="RECON & SYRINGE LAB">RECON &amp; SYRINGE LAB</span></h2>
                <p>Precision peptide reconstitution, bacteriostatic dilution math, and live U-100 insulin syringe draw gauge.</p>
                <div class="ai-prompt-chips">
                    ${RECON_PRESETS.map(p => `<button class="recon-preset-btn ai-chip-btn ${p.id===preset.id?'active':''}" onclick="window.applyReconPreset('${p.id}')">${p.label}</button>`).join('')}
                </div>
            </div>

            <div class="recon-grid">
                <div class="recon-controls glass-card">
                    <div class="recon-panel-title"><i class="fas fa-sliders-h"></i> DILUTION_PARAMETERS</div>
                    <div class="generator-form" style="margin-top: 12px;">
                        <div class="form-group">
                            <label>Vial Strength</label>
                            <div class="recon-input-combo">
                                <input type="number" id="recon-vial-amt" step="any" min="0.1" value="${preset.vialAmount}" oninput="window.updateReconCalc()">
                                <select id="recon-vial-unit" onchange="window.syncReconUnits()">
                                    <option value="mg" ${preset.vialUnit==='mg'?'selected':''}>mg</option>
                                    <option value="IU" ${preset.vialUnit==='IU'?'selected':''}>IU</option>
                                </select>
                            </div>
                        </div>
                        <div class="form-group">
                            <label>BAC Water Added (mL)</label>
                            <input type="number" id="recon-water-ml" step="0.1" min="0.1" value="${preset.waterMl}" oninput="window.updateReconCalc()">
                        </div>
                        <div class="form-group">
                            <label>Target Dose per Pin</label>
                            <div class="recon-input-combo">
                                <input type="number" id="recon-dose-val" step="any" min="0.1" value="${preset.doseVal}" oninput="window.updateReconCalc()">
                                <select id="recon-dose-unit" onchange="window.updateReconCalc()">
                                    <option value="mcg" ${preset.doseUnit==='mcg'?'selected':''}>mcg</option>
                                    <option value="mg" ${preset.doseUnit==='mg'?'selected':''}>mg</option>
                                    <option value="IU" ${preset.doseUnit==='IU'?'selected':''}>IU</option>
                                </select>
                            </div>
                        </div>
                        <div class="form-group">
                            <label>Syringe Size</label>
                            <select id="recon-syringe-ml" onchange="window.updateReconCalc()">
                                <option value="0.3" ${preset.syringeMl===0.3?'selected':''}>0.3 mL (30 Units U-100)</option>
                                <option value="0.5" ${preset.syringeMl===0.5?'selected':''}>0.5 mL (50 Units U-100)</option>
                                <option value="1.0" ${preset.syringeMl===1.0?'selected':''}>1.0 mL (100 Units U-100)</option>
                                <option value="3.0" ${preset.syringeMl===3.0?'selected':''}>3.0 mL (IM Standard)</option>
                            </select>
                        </div>
                    </div>

                    <div class="recon-metrics-grid" id="recon-metrics-grid"></div>

                    <div style="margin-top: 16px; display: flex; gap: 10px;">
                        <button class="cyber-btn" onclick="window.saveReconToVault()" style="margin:0; flex:1; border-color: var(--accent); color: var(--accent); font-size: 11px;">
                            <i class="fas fa-save"></i> SAVE_CALC_TO_VAULT
                        </button>
                    </div>
                </div>

                <div class="recon-visualizer glass-card">
                    <div class="recon-panel-title"><i class="fas fa-syringe"></i> LIVE_BARREL_DRAW_GAUGE</div>
                    <div id="recon-syringe-svg-wrap" class="recon-syringe-svg-wrap"></div>
                    <div id="recon-draw-callout" class="recon-draw-callout"></div>
                </div>
            </div>
        </div>
    `;

    window.updateReconCalc();
};

window.applyReconPreset = function(presetId) {
    const p = RECON_PRESETS.find(x => x.id === presetId);
    if (!p) return;
    document.getElementById('recon-vial-amt').value = p.vialAmount;
    document.getElementById('recon-vial-unit').value = p.vialUnit;
    document.getElementById('recon-water-ml').value = p.waterMl;
    document.getElementById('recon-dose-val').value = p.doseVal;
    document.getElementById('recon-dose-unit').value = p.doseUnit;
    document.getElementById('recon-syringe-ml').value = String(p.syringeMl);
    document.querySelectorAll('.recon-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.innerText === p.label);
    });
    window.updateReconCalc();
};

window.syncReconUnits = function() {
    const vUnit = document.getElementById('recon-vial-unit')?.value;
    const dUnitEl = document.getElementById('recon-dose-unit');
    if (!dUnitEl) return;
    if (vUnit === 'IU') dUnitEl.value = 'IU';
    else if (dUnitEl.value === 'IU') dUnitEl.value = 'mcg';
    window.updateReconCalc();
};

window.updateReconCalc = function() {
    const vialAmt = Math.max(0.001, parseFloat(document.getElementById('recon-vial-amt')?.value) || 0);
    const vialUnit = document.getElementById('recon-vial-unit')?.value || 'mg';
    const waterMl = Math.max(0.01, parseFloat(document.getElementById('recon-water-ml')?.value) || 1);
    const doseVal = Math.max(0.001, parseFloat(document.getElementById('recon-dose-val')?.value) || 0);
    const doseUnit = document.getElementById('recon-dose-unit')?.value || 'mcg';
    const syringeMl = parseFloat(document.getElementById('recon-syringe-ml')?.value) || 1.0;

    // Normalize both to micro-base (mcg or IU)
    let totalBase = vialUnit === 'mg' ? vialAmt * 1000 : vialAmt;
    let targetBase = doseUnit === 'mg' ? doseVal * 1000 : doseVal;

    // Guard mismatch between IU vial and mcg/mg dose
    const unitMismatch = (vialUnit === 'IU' && doseUnit !== 'IU') || (vialUnit === 'mg' && doseUnit === 'IU');

    const concPerMl = totalBase / waterMl;
    const drawMl = concPerMl > 0 ? targetBase / concPerMl : 0;
    const u100Units = drawMl * 100;
    const dosesPerVial = targetBase > 0 ? Math.floor(totalBase / targetBase) : 0;
    const fillPct = Math.min(100, Math.max(0, (drawMl / syringeMl) * 100));
    const exceedsSyringe = drawMl > syringeMl;

    const metricsEl = document.getElementById('recon-metrics-grid');
    if (metricsEl) {
        const concLabel = vialUnit === 'IU'
            ? `${(concPerMl / 100).toFixed(2)} IU / unit`
            : `${(concPerMl / 100).toFixed(1)} mcg / unit`;
        metricsEl.innerHTML = `
            <div class="recon-metric"><span class="rm-lbl">DRAW VOLUME</span><strong class="rm-val" style="color:${exceedsSyringe ? 'var(--red)' : 'var(--accent)'}">${drawMl.toFixed(3)} mL</strong></div>
            <div class="recon-metric"><span class="rm-lbl">U-100 TICK MARK</span><strong class="rm-val" style="color:${exceedsSyringe ? 'var(--red)' : '#b5ff4d'}">${syringeMl === 3.0 ? drawMl.toFixed(2) + ' mL' : u100Units.toFixed(1) + ' Units'}</strong></div>
            <div class="recon-metric"><span class="rm-lbl">CONCENTRATION</span><strong class="rm-val">${concLabel}</strong></div>
            <div class="recon-metric"><span class="rm-lbl">DOSES / VIAL</span><strong class="rm-val" style="color:#00ffaa">${dosesPerVial} pins</strong></div>
        `;
    }

    const svgWrap = document.getElementById('recon-syringe-svg-wrap');
    const callout = document.getElementById('recon-draw-callout');
    const maxUnits = Math.round(syringeMl * 100);
    const barMaxW = 300;
    const fluidW = Math.round((fillPct / 100) * barMaxW);

    if (svgWrap) {
        const ticks = [];
        const tickCount = 10;
        for (let i = 0; i <= tickCount; i++) {
            const x = 90 + (i / tickCount) * barMaxW;
            const valLabel = syringeMl === 3.0
                ? ((i / tickCount) * 3).toFixed(1) + 'mL'
                : Math.round((i / tickCount) * maxUnits);
            ticks.push(`
                <line x1="${x}" y1="42" x2="${x}" y2="${i%2===0 ? 60 : 52}" stroke="rgba(255,255,255,0.45)" stroke-width="1.2"/>
                ${i % 2 === 0 ? `<text x="${x}" y="34" fill="#9fb0c2" font-size="10" font-family="JetBrains Mono, monospace" text-anchor="middle">${valLabel}</text>` : ''}
            `);
        }
        const fluidColor = exceedsSyringe ? '#ff3a5c' : '#00f0ff';

        svgWrap.innerHTML = `
            <svg viewBox="0 0 500 120" class="recon-syringe-svg" role="img" aria-label="Syringe Draw Gauge">
                <!-- Needle Hub & Tip -->
                <rect x="20" y="68" width="45" height="3" rx="1" fill="#88a0b8"/>
                <polygon points="65,61 88,64 88,75 65,78" fill="#4f6478"/>
                <!-- Glass Barrel -->
                <rect x="88" y="42" width="${barMaxW + 4}" height="55" rx="4" fill="rgba(10,18,26,0.9)" stroke="rgba(0,240,255,0.4)" stroke-width="1.5"/>
                <!-- Fluid Fill -->
                <rect x="90" y="44" width="${fluidW}" height="51" rx="2" fill="${fluidColor}" fill-opacity="0.35"/>
                <rect x="${90 + Math.max(0, fluidW - 3)}" y="43" width="3" height="53" fill="${fluidColor}"/>
                <!-- Plunger Rod & Thumb -->
                <rect x="${90 + fluidW}" y="64" width="${Math.max(16, 370 - fluidW)}" height="11" rx="2" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.3)"/>
                <rect x="${Math.min(472, 90 + fluidW + Math.max(16, 370 - fluidW))}" y="48" width="8" height="43" rx="2" fill="var(--accent)"/>
                <!-- Flange -->
                <rect x="392" y="34" width="6" height="71" rx="2" fill="rgba(255,255,255,0.35)"/>
                <!-- Graduation Marks -->
                ${ticks.join('')}
            </svg>
        `;
    }

    if (callout) {
        if (unitMismatch) {
            callout.innerHTML = `<span style="color:var(--red);"><i class="fas fa-exclamation-triangle"></i> UNIT MISMATCH: Match vial unit (${vialUnit}) with compatible dose unit.</span>`;
        } else if (exceedsSyringe) {
            callout.innerHTML = `<span style="color:var(--red);"><i class="fas fa-exclamation-triangle"></i> OVERFLOW: Target draw (${drawMl.toFixed(2)} mL) exceeds a ${syringeMl} mL syringe. Select a larger barrel or reduce BAC water.</span>`;
        } else {
            callout.innerHTML = `Draw to <strong>${syringeMl === 3.0 ? drawMl.toFixed(2) + ' mL' : 'the ' + u100Units.toFixed(1) + ' unit mark'}</strong> (${drawMl.toFixed(3)} mL) using a <strong>${syringeMl} mL</strong> syringe.`;
        }
    }

    window._lastReconSummary = { vialAmt, vialUnit, waterMl, doseVal, doseUnit, syringeMl, drawMl, u100Units, dosesPerVial };
};

window.saveReconToVault = async function() {
    const r = window._lastReconSummary;
    if (!r) return;
    const ok = await saveVaultRecord({
        id: 'recon_' + Date.now(),
        title: `RECON_CALC // ${r.vialAmt}${r.vialUnit} in ${r.waterMl}mL`,
        type: 'RECON_CALC',
        timestamp: new Date().toISOString(),
        content: `<p>Target: <strong>${r.doseVal} ${r.doseUnit}</strong> &bull; Draw: <strong>${r.drawMl.toFixed(3)} mL (${r.u100Units.toFixed(1)} U-100 units)</strong> &bull; Total Doses: <strong>${r.dosesPerVial}</strong></p>`
    });
    if (ok) showNotify("RECON_SAVED: Dilution calculation stored in Vault.", 'success');
};

// --- Pharmacological Diet & Macro Optimizer Engine ---
let nutritionStep = 0; // Starts at 0 for Biometrics
let nutritionData = { units: 'metric', weight: 80, height: 180, age: 25, sex: 'male', bf: '', goal: '', diet: '', cadence: '', activity: '', anabolicTier: 'auto' };

function loadNutritionView() {
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    nutritionStep = 0;
    nutritionData = { units: 'metric', weight: 80, height: 180, age: 25, sex: 'male', bf: '', goal: '', diet: '', cadence: '', activity: '', anabolicTier: 'auto' };
    
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('nutrition-nav-btn')) document.getElementById('nutrition-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "DIET_MACRO_OPTIMIZER";

    renderNutritionStep();
}

window.setNutritionUnits = function(u) {
    if (nutritionData.units === u) return;
    
    // Convert current values
    if (u === 'imperial' && nutritionData.units === 'metric') {
        nutritionData.weight = Math.round(nutritionData.weight * 2.20462);
        nutritionData.height = Math.round(nutritionData.height / 2.54);
    } else if (u === 'metric' && nutritionData.units === 'imperial') {
        nutritionData.weight = Math.round(nutritionData.weight / 2.20462);
        nutritionData.height = Math.round(nutritionData.height * 2.54);
    }
    
    nutritionData.units = u;
    renderNutritionStep();
}

function renderNutritionStep() {
    const mount = document.getElementById('article-mount');
    mount.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.className = 'finder-wrapper';

    const track = `
        <div class="finder-progress-track">
            <div class="progress-step ${nutritionStep >= 0 ? 'active' : ''} ${nutritionStep > 0 ? 'completed' : ''}">BIO</div>
            <div class="progress-step ${nutritionStep >= 1 ? 'active' : ''} ${nutritionStep > 1 ? 'completed' : ''}">OBJ</div>
            <div class="progress-step ${nutritionStep >= 2 ? 'active' : ''} ${nutritionStep > 2 ? 'completed' : ''}">TYP</div>
            <div class="progress-step ${nutritionStep >= 3 ? 'active' : ''} ${nutritionStep > 3 ? 'completed' : ''}">TIM</div>
            <div class="progress-step ${nutritionStep >= 4 ? 'active' : ''} ${nutritionStep > 4 ? 'completed' : ''}">ACT</div>
            <div class="progress-step ${nutritionStep >= 5 ? 'active' : ''}">RES</div>
        </div>
    `;

    let content = '';

    if (nutritionStep === 0) {
        const wLabel = nutritionData.units === 'metric' ? 'WEIGHT (KG)' : 'WEIGHT (LBS)';
        const hLabel = nutritionData.units === 'metric' ? 'HEIGHT (CM)' : 'HEIGHT (IN)';
        const wVal = nutritionData.weight || (nutritionData.units === 'metric' ? 80 : 176);
        const hVal = nutritionData.height || (nutritionData.units === 'metric' ? 180 : 70);
        
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">BIOMETRIC_&_STACK_INPUT</h1>
                <p>Provide physical specifications and performance stack context for precision metabolic modeling.</p>
            </div>
            
            <div style="text-align: center; margin-bottom: 20px;">
                <button class="cyber-btn ${nutritionData.units === 'metric' ? 'active' : ''}" onclick="setNutritionUnits('metric')" style="width: auto; padding: 5px 15px; margin-right: 10px;">METRIC</button>
                <button class="cyber-btn ${nutritionData.units === 'imperial' ? 'active' : ''}" onclick="setNutritionUnits('imperial')" style="width: auto; padding: 5px 15px;">IMPERIAL</button>
            </div>
            
            <div class="biometric-grid" style="max-width: 520px; margin: 0 auto 30px auto;">
                <div class="bio-input-wrap">
                    <label>${wLabel}</label>
                    <input type="number" id="bio-weight" value="${wVal}">
                </div>
                <div class="bio-input-wrap">
                    <label>${hLabel}</label>
                    <input type="number" id="bio-height" value="${hVal}">
                </div>
                <div class="bio-input-wrap">
                    <label>AGE</label>
                    <input type="number" id="bio-age" value="${nutritionData.age}">
                </div>
                <div class="bio-input-wrap">
                    <label>SEX</label>
                    <select id="bio-sex" style="width: 100%; padding: 10px; background: rgba(0,0,0,0.5); border: 1px solid var(--border); color: #fff; font-family: var(--font-m);">
                        <option value="male" ${nutritionData.sex === 'male' ? 'selected' : ''}>MALE</option>
                        <option value="female" ${nutritionData.sex === 'female' ? 'selected' : ''}>FEMALE</option>
                    </select>
                </div>
                <div class="bio-input-wrap" style="grid-column: 1 / -1;">
                    <label>BODY FAT % (OPTIONAL - ENABLES KATCH-MCARDLE)</label>
                    <input type="number" id="bio-bf" placeholder="e.g. 15" value="${nutritionData.bf || ''}">
                </div>
                <div class="bio-input-wrap" style="grid-column: 1 / -1;">
                    <label style="color: var(--accent);">ANABOLIC STACK CONTEXT (MPS MULTIPLIER)</label>
                    <select id="bio-anabolic-tier" style="width: 100%; padding: 10px; background: rgba(0,0,0,0.6); border: 1px solid var(--accent); color: var(--accent); font-family: var(--font-m); font-size: 12px; border-radius: 4px;">
                        <option value="auto" ${(nutritionData.anabolicTier || 'auto') === 'auto' ? 'selected' : ''}>⚡ AUTO-DETECT ACTIVE CYCLE STACK</option>
                        <option value="natty" ${nutritionData.anabolicTier === 'natty' ? 'selected' : ''}>🌿 NATURAL / PHYSIOLOGICAL (1.0x MPS Base)</option>
                        <option value="cruise" ${nutritionData.anabolicTier === 'cruise' ? 'selected' : ''}>💉 ENHANCED // TRT / CRUISE (1.15x MPS)</option>
                        <option value="moderate" ${nutritionData.anabolicTier === 'moderate' ? 'selected' : ''}>🚀 ENHANCED // MODERATE AAS CYCLE (1.35x MPS)</option>
                        <option value="heavy" ${nutritionData.anabolicTier === 'heavy' ? 'selected' : ''}>🔥 ENHANCED // HEAVY AAS & ORAL STRAIN (1.6x MPS)</option>
                    </select>
                </div>
            </div>

            <div style="text-align: center; margin-top: 30px;">
                <button class="cyber-btn" onclick="saveBiometrics()">INITIALIZE_CALIBRATION</button>
            </div>
        `;
    } else if (nutritionStep === 1) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">METABOLIC_GOAL</h1>
                <p>Define the desired physiological shift.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setNutritionData('goal', 'bulk')">
                    <span class="icon">🥩</span>
                    <h3>LEAN_MASS_BULK</h3>
                    <p>Calculated surplus for maximum tissue accumulation.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('goal', 'cut')">
                    <span class="icon">🔥</span>
                    <h3>FAT_OXIDATION</h3>
                    <p>Precise deficit to strip lipid layers while sparing muscle.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('goal', 'recomp')">
                    <span class="icon">⚖️</span>
                    <h3>RECOMPOSITION</h3>
                    <p>Optimization for shifting body composition at maintenance.</p>
                </div>
            </div>
        `;
    } else if (nutritionStep === 2) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">DIETARY_FRAMEWORK</h1>
                <p>Select the nutritional system for this blueprint.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setNutritionData('diet', 'balanced')">
                    <span class="icon">🥗</span>
                    <h3>BALANCED_CORE</h3>
                    <p>Versatile high-performance split. Optimal for most athletes.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('diet', 'keto')">
                    <span class="icon">🥑</span>
                    <h3>KETOGENIC</h3>
                    <p>Forced fat metabolism via carbohydrate restriction.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('diet', 'carnivore')">
                    <span class="icon">🍖</span>
                    <h3>CARNIVORE</h3>
                    <p>Zero-carb, animal-only. Minimal systemic inflammation.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('diet', 'vegan')">
                    <span class="icon">🌱</span>
                    <h3>PLANT_BASED</h3>
                    <p>Zero animal products. Focused on clean micronutrients.</p>
                </div>
            </div>
        `;
    } else if (nutritionStep === 3) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">MEAL_CADENCE</h1>
                <p>Select nutrient timing protocol.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setNutritionData('cadence', 'standard')">
                    <span class="icon">⏰</span>
                    <h3>STANDARD (4-5 MEALS)</h3>
                    <p>Consistent amino acid drip throughout the waking hours.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('cadence', 'if')">
                    <span class="icon">⏳</span>
                    <h3>INTERMITTENT FASTING</h3>
                    <p>16:8 Protocol. Condensed feeding window for enhanced insulin sensitivity.</p>
                </div>
            </div>
        `;
    } else if (nutritionStep === 4) {
        content = `
            ${track}
            <div class="ai-header" style="text-align: center;">
                <h1 class="glitch-large">EXPENDITURE_LOAD</h1>
                <p>Select activity level.</p>
            </div>
            <div class="finder-option-grid">
                <div class="finder-card" onclick="setNutritionData('activity', 'low')">
                    <span class="icon">🖱️</span>
                    <h3>SEDENTARY</h3>
                    <p>Minimal movement.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('activity', 'mid')">
                    <span class="icon">🏋️</span>
                    <h3>ACTIVE_RESEARCH</h3>
                    <p>3-5 sessions/week.</p>
                </div>
                <div class="finder-card" onclick="setNutritionData('activity', 'high')">
                    <span class="icon">⚔️</span>
                    <h3>ELITE_OPERATOR</h3>
                    <p>Daily heavy training.</p>
                </div>
            </div>
        `;
    } else if (nutritionStep === 5) {
        const plan = generateDietPlan();
        const p_pct = Math.round((plan.p * 4 / plan.cals) * 100);
        const c_pct = Math.round((plan.c * 4 / plan.cals) * 100);
        const f_pct = Math.round((plan.f * 9 / plan.cals) * 100);
        
        content = `
            ${track}
            <div class="diagnosis-result-wrap">
                <div class="ai-header" style="text-align: center; margin-bottom: 30px;">
                    <span class="cyber-badge" style="border-color: #00ffaa; color: #00ffaa;">PHARMACOLOGICAL_NUTRITION_MODEL_V3</span>
                    <h1 class="glitch-large" style="color: #00ffaa; text-shadow: 0 0 15px rgba(0,255,170,0.5);">NUTRITIONAL_DOSSIER</h1>
                    <div style="font-family: var(--font-m); font-size: 11px; color: var(--accent2); margin-top: 6px;">
                        ANABOLIC MPS FACTOR: <span style="font-family: var(--font-d); color: #fff;">${plan.mpsBadgeText}</span> ${plan.activeStackName ? `<span style="color:var(--accent);">[${plan.activeStackName}]</span>` : ''}
                    </div>
                </div>

                <div class="macro-blueprint" style="box-shadow: inset 0 0 20px rgba(0, 240, 255, 0.05); animation: slideUpFade 0.6s ease-out forwards; opacity: 0;">
                    <div style="font-size: 10px; color: var(--accent); letter-spacing: 3px; margin-bottom: 10px; text-transform: uppercase; animation: fadeInSimple 0.8s ease-out 0.2s forwards; opacity: 0;">PERSONALIZED_TARGETS // ${nutritionData.weight}${nutritionData.units === 'metric' ? 'KG' : 'LBS'} | ${nutritionData.age}Y | ${nutritionData.sex.toUpperCase()} ${nutritionData.bf ? '| '+nutritionData.bf+'% BF' : ''}</div>
                    <div style="font-size: 28px; font-family: 'Orbitron', monospace; color: #fff; text-shadow: 0 0 10px rgba(255,255,255,0.2); animation: popInBounce 0.6s ease-out 0.4s forwards; opacity: 0;">${plan.cals} <span style="font-size: 12px; color: var(--accent);">KCAL / DAY</span></div>
                    
                    <div class="macro-ring-wrap" style="display: flex; justify-content: space-around; margin-top: 25px;">
                        <div class="macro-ring" style="position: relative; width: 90px; height: 90px; display: flex; align-items: center; justify-content: center; animation: popInBounce 0.5s ease-out 0.6s forwards; opacity: 0;">
                            <svg viewBox="0 0 100 100" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform: rotate(-90deg);">
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke: rgba(255,255,255,0.05); stroke-width: 6;"></circle>
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke-width: 6; stroke-linecap: round; stroke-dasharray: 251.2; stroke-dashoffset: ${251.2 - (251.2 * p_pct) / 100}; stroke: #ff3a5c; transition: stroke-dashoffset 1.5s ease-out 0.8s;"></circle>
                            </svg>
                            <div style="position: relative; z-index: 2; text-align: center;">
                                <span style="font-size: 1.1rem; font-family: 'Orbitron', monospace; display: block; color: #fff;">${plan.p}G</span>
                                <span style="font-size: 0.55rem; color: var(--muted); letter-spacing: 1px;">PRO (${p_pct}%)</span>
                            </div>
                        </div>
                        <div class="macro-ring" style="position: relative; width: 90px; height: 90px; display: flex; align-items: center; justify-content: center; animation: popInBounce 0.5s ease-out 0.75s forwards; opacity: 0;">
                            <svg viewBox="0 0 100 100" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform: rotate(-90deg);">
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke: rgba(255,255,255,0.05); stroke-width: 6;"></circle>
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke-width: 6; stroke-linecap: round; stroke-dasharray: 251.2; stroke-dashoffset: ${251.2 - (251.2 * c_pct) / 100}; stroke: #00f0ff; transition: stroke-dashoffset 1.5s ease-out 0.95s;"></circle>
                            </svg>
                            <div style="position: relative; z-index: 2; text-align: center;">
                                <span style="font-size: 1.1rem; font-family: 'Orbitron', monospace; display: block; color: #fff;">${plan.c}G</span>
                                <span style="font-size: 0.55rem; color: var(--muted); letter-spacing: 1px;">CRB (${c_pct}%)</span>
                            </div>
                        </div>
                        <div class="macro-ring" style="position: relative; width: 90px; height: 90px; display: flex; align-items: center; justify-content: center; animation: popInBounce 0.5s ease-out 0.9s forwards; opacity: 0;">
                            <svg viewBox="0 0 100 100" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform: rotate(-90deg);">
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke: rgba(255,255,255,0.05); stroke-width: 6;"></circle>
                                <circle cx="50" cy="50" r="40" style="fill: none; stroke-width: 6; stroke-linecap: round; stroke-dasharray: 251.2; stroke-dashoffset: ${251.2 - (251.2 * f_pct) / 100}; stroke: #ffaa00; transition: stroke-dashoffset 1.5s ease-out 1.1s;"></circle>
                            </svg>
                            <div style="position: relative; z-index: 2; text-align: center;">
                                <span style="font-size: 1.1rem; font-family: 'Orbitron', monospace; display: block; color: #fff;">${plan.f}G</span>
                                <span style="font-size: 0.55rem; color: var(--muted); letter-spacing: 1px;">FAT (${f_pct}%)</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="nutrition-grid">
                    <div class="detail-section">
                        <h3 style="font-family: 'Orbitron', monospace; font-size: 0.9rem; color: var(--accent); margin-bottom: 15px; border-bottom: 1px solid rgba(0, 240, 255, 0.2); padding-bottom: 5px;">DAILY_MEAL_PLAN (${nutritionData.cadence === 'if' ? '16:8 FASTING' : 'STANDARD'})</h3>
                        ${plan.meals.map(m => `
                            <div class="meal-plan-card cool-card">
                                <span class="meal-time"><i class="fas fa-clock" style="margin-right: 5px;"></i>${m.time}</span>
                                <div class="meal-content">${m.desc}</div>
                            </div>
                        `).join('')}
                    </div>
                    
                    <div class="detail-section">
                        <h3 style="font-family: 'Orbitron', monospace; font-size: 0.9rem; color: #00ffaa; margin-bottom: 15px; border-bottom: 1px solid rgba(0, 255, 170, 0.2); padding-bottom: 5px;">SUPPLEMENT_&_ORGAN_STACK</h3>
                        <div class="stack-grid">
                            ${plan.stack.map(s => `
                                <div class="stack-card cool-card">
                                    <div class="title"><i class="fas fa-capsules" style="color: #00ffaa; margin-right: 8px;"></i>${s.name}</div>
                                    <div class="desc" style="margin-top: 5px; opacity: 0.8;">${s.dose}</div>
                                </div>
                            `).join('')}
                        </div>

                        <!-- Intra-Workout Protocol Card -->
                        <div class="meal-plan-card cool-card" style="margin-top: 15px; border-color: rgba(0, 240, 255, 0.3);">
                            <span class="meal-time" style="color: #00f0ff;"><i class="fas fa-bolt"></i> INTRA_WORKOUT_PROTOCOL</span>
                            <div class="meal-content">${plan.intraCarbs}</div>
                        </div>

                        <!-- Hydration & Electrolytes Card -->
                        <div class="meal-plan-card cool-card" style="margin-top: 15px; border-color: rgba(0, 150, 255, 0.3);">
                            <span class="meal-time" style="color: #00aaff;"><i class="fas fa-tint"></i> HYDRATION_&_ELECTROLYTE_TARGETS</span>
                            <div class="meal-content" style="font-size:12px; line-height:1.6;">
                                Water Intake: <strong style="color: #00aaff;">${plan.water}L / Day</strong><br>
                                Sodium (Na): <strong style="color: #fff;">${plan.sodiumMg}</strong><br>
                                Potassium (K): <strong style="color: #fff;">${plan.potassiumMg}</strong><br>
                                Magnesium (Mg): <strong style="color: #fff;">${plan.magnesiumMg}</strong>
                            </div>
                        </div>

                        <div class="chef-notes cool-card" style="margin-top: 15px;">
                            <strong style="color: #ffaa00;"><i class="fas fa-exclamation-triangle"></i> ANABOLIC_PARTITIONING_NOTES:</strong><br>
                            <span style="opacity: 0.9;">${plan.notes}</span>
                        </div>
                    </div>
                </div>

                <div style="text-align: center; margin-top: 40px; display: flex; justify-content: center; gap: 15px;">
                    <button class="cyber-btn" onclick="loadNutritionView()" style="width: auto;"><i class="fas fa-redo"></i> RESTART</button>
                    <button class="cyber-btn" onclick="saveDietToVault(${plan.cals}, ${plan.p}, ${plan.c}, ${plan.f})" style="width: auto; border-color: #00ffaa; color: #00ffaa; box-shadow: 0 0 10px rgba(0,255,170,0.2);"><i class="fas fa-save"></i> SAVE_TO_VAULT</button>
                </div>
            </div>
        `;
    }

    wrapper.innerHTML = content;
    // Animate rings after mounting
    setTimeout(() => {
        const rings = document.querySelectorAll('.ring-fg');
        rings.forEach(r => {
            const offset = r.style.strokeDashoffset;
            r.style.strokeDashoffset = '251.2'; // start from empty
            // force reflow
            r.getBoundingClientRect();
            r.style.strokeDashoffset = offset;
        });
    }, 50);

    mount.appendChild(wrapper);
}

window.saveBiometrics = function() {
    nutritionData.weight = parseFloat(document.getElementById('bio-weight').value) || (nutritionData.units === 'metric' ? 80 : 176);
    nutritionData.height = parseFloat(document.getElementById('bio-height').value) || (nutritionData.units === 'metric' ? 180 : 70);
    nutritionData.age = parseInt(document.getElementById('bio-age').value) || 25;
    nutritionData.sex = document.getElementById('bio-sex').value;
    nutritionData.bf = document.getElementById('bio-bf').value ? parseFloat(document.getElementById('bio-bf').value) : '';
    nutritionData.anabolicTier = document.getElementById('bio-anabolic-tier') ? document.getElementById('bio-anabolic-tier').value : 'auto';
    
    const overlay = document.createElement('div');
    overlay.className = 'scanning-overlay';
    overlay.innerHTML = `
        <div class="scan-line"></div>
        <div style="font-family: 'Orbitron', monospace; color: var(--accent); letter-spacing: 5px; margin-top: 20px; animation: blinker 0.5s infinite;">SYNCHRONIZING_BIOMETRICS...</div>
    `;
    document.body.appendChild(overlay);

    setTimeout(() => {
        overlay.remove();
        nutritionStep = 1;
        renderNutritionStep();
    }, 1000);
}

window.setNutritionData = function(key, val) {
    nutritionData[key] = val;
    
    const overlay = document.createElement('div');
    overlay.className = 'scanning-overlay';
    overlay.innerHTML = `
        <div class="scan-line"></div>
        <div style="font-family: 'Orbitron', monospace; color: var(--accent); letter-spacing: 5px; margin-top: 20px; animation: blinker 0.5s infinite;">CALCULATING_METABOLICS...</div>
    `;
    document.body.appendChild(overlay);

    setTimeout(() => {
        overlay.remove();
        nutritionStep++;
        renderNutritionStep();
    }, 800);
}

function generateDietPlan() {
    let weightKg = nutritionData.units === 'metric' ? nutritionData.weight : nutritionData.weight / 2.20462;
    let heightCm = nutritionData.units === 'metric' ? nutritionData.height : nutritionData.height * 2.54;

    // Detect Anabolic Tier
    let tier = nutritionData.anabolicTier || 'auto';
    let activeStackName = '';
    let isOralInStack = false;

    if (tier === 'auto') {
        if (window.customStack && window.customStack.length > 0) {
            const count = customStack.length;
            const hasOrals = customStack.some(s => {
                const c = WIKI_DATA.find(x => x.id === s.id);
                return c?.type === 'Oral' || c?.folder?.includes('Oral');
            });
            isOralInStack = hasOrals;
            const totalMg = customStack.reduce((sum, s) => sum + (parseFloat(s.dosage) || 0), 0);

            if (totalMg > 1000 || (count >= 3 && hasOrals)) {
                tier = 'heavy';
            } else if (totalMg > 300 || count >= 2) {
                tier = 'moderate';
            } else {
                tier = 'cruise';
            }
            activeStackName = `${count} COMPOUND(S) [${totalMg}MG/WK]`;
        } else {
            tier = 'natty';
            activeStackName = 'NATURAL / PHYSIOLOGICAL';
        }
    }

    // BMR Calculation
    let bmr = 0;
    if (nutritionData.bf) {
        const leanMass = weightKg * (1 - (nutritionData.bf / 100));
        bmr = 370 + (21.6 * leanMass);
    } else {
        if (nutritionData.sex === 'male') {
            bmr = (10 * weightKg) + (6.25 * heightCm) - (5 * nutritionData.age) + 5;
        } else {
            bmr = (10 * weightKg) + (6.25 * heightCm) - (5 * nutritionData.age) - 161;
        }
    }
    
    let multiplier = 1.2;
    if (nutritionData.activity === 'mid') multiplier = 1.55;
    if (nutritionData.activity === 'high') multiplier = 1.9;

    let tdee = Math.round(bmr * multiplier);

    if (nutritionData.goal === 'bulk') tdee += 450;
    if (nutritionData.goal === 'cut') tdee -= 550;

    // Protein Factor based on Anabolic Tier & MPS Multiplier
    let proteinFactor = 2.0; // g/kg
    let mpsBadgeText = '1.0x PHYSIOLOGICAL';

    if (tier === 'cruise') {
        proteinFactor = 2.3;
        mpsBadgeText = '1.15x ENHANCED (TRT/CRUISE)';
    } else if (tier === 'moderate') {
        proteinFactor = 2.8;
        mpsBadgeText = '1.35x ANABOLIC (HIGH NITROGEN)';
    } else if (tier === 'heavy') {
        proteinFactor = 3.4;
        mpsBadgeText = '1.60x HYPER-ANABOLIC (MAX NITROGEN)';
    }

    let p = Math.round(weightKg * proteinFactor);
    let c = 200, f = 60;

    if (nutritionData.diet === 'keto') {
        p = Math.round(weightKg * (proteinFactor * 1.05));
        c = 30;
        f = Math.round((tdee - (p * 4) - (c * 4)) / 9);
    } else if (nutritionData.diet === 'carnivore') {
        p = Math.round(tdee * 0.48 / 4);
        c = 0;
        f = Math.round((tdee - (p * 4)) / 9);
    } else if (nutritionData.diet === 'balanced') {
        c = Math.round((tdee * 0.42) / 4);
        f = Math.round((tdee - (p * 4) - (c * 4)) / 9);
    } else if (nutritionData.diet === 'vegan') {
        p = Math.round(weightKg * (proteinFactor * 0.9));
        c = Math.round((tdee * 0.55) / 4);
        f = Math.round((tdee - (p * 4) - (c * 4)) / 9);
    }

    // Hydration & Electrolytes
    let waterFactor = tier === 'heavy' || tier === 'moderate' ? 0.055 : 0.042;
    const water = Math.max(3.5, weightKg * waterFactor).toFixed(1);

    const sodiumMg = tier === 'heavy' ? '4500mg - 5500mg' : tier === 'moderate' ? '4000mg - 4800mg' : '3000mg - 3800mg';
    const potassiumMg = tier === 'heavy' ? '4000mg - 4800mg' : '3500mg - 4000mg';
    const magnesiumMg = tier === 'heavy' ? '500mg' : '400mg';

    // Intra-Workout Protocol
    let intraCarbs = tier === 'heavy' || tier === 'moderate' ? (nutritionData.goal === 'bulk' ? '45g-60g HBCD Dextrin + 10g EAAs + 500mg Sodium' : '25g HBCD Dextrin + 10g EAAs + 500mg Sodium') : '10g EAA + Electrolytes';

    let mealsCount = nutritionData.cadence === 'if' ? 3 : 4;
    let proteinPerMeal = Math.round(p / mealsCount);
    
    let meals = [];
    
    if (nutritionData.cadence === 'if') {
        meals = [
            { time: '12:00 // MEAL_01 (FAST_BREAKER)', desc: getMealDesc('breakfast', proteinPerMeal) },
            { time: '16:00 // MEAL_02 (PRE_WORKOUT)', desc: getMealDesc('lunch', proteinPerMeal) },
            { time: '20:00 // MEAL_03 (POST_WORKOUT_DINNER)', desc: getMealDesc('dinner', proteinPerMeal) }
        ];
    } else {
        meals = [
            { time: '08:00 // MEAL_01', desc: getMealDesc('breakfast', proteinPerMeal) },
            { time: '13:00 // MEAL_02', desc: getMealDesc('lunch', proteinPerMeal) },
            { time: '17:00 // PRE_WORKOUT', desc: getMealDesc('snack', proteinPerMeal) },
            { time: '20:30 // POST_WORKOUT_DINNER', desc: getMealDesc('dinner', proteinPerMeal) }
        ];
    }

    const stack = [
        { name: 'Creatine Monohydrate', dose: '5g Daily (Intracellular Hydration)' },
        { name: 'Omega-3 Fish Oil', dose: '3000mg (Lipid & Vascular Support)' },
        { name: 'Vitamin D3 + K2', dose: '5000 IU (Hormonal Regulation)' }
    ];

    if (isOralInStack || tier === 'heavy') {
        stack.push({ name: 'TUDCA + NAC Shield', dose: '500mg TUDCA + 1200mg NAC (Hepatic Protection)' });
        stack.push({ name: 'Citrus Bergamot', dose: '1000mg Daily (HDL/LDL Lipid Repair)' });
    }

    if (nutritionData.diet === 'keto') stack.push({ name: 'Electrolyte Complex', dose: 'Sodium / Potassium / Magnesium' });
    if (nutritionData.goal === 'bulk') stack.push({ name: 'Beta-Alanine', dose: '3.2g (Buffering & Endurance)' });
    if (nutritionData.cadence === 'if') stack.push({ name: 'Black Coffee / Green Tea', dose: 'Fasting Window (Autophagy)' });

    const notes = tier === 'heavy' || tier === 'moderate' ? 
        "Anabolic MPS multiplier active: Protein intake is elevated to match increased androgen receptor density and muscle protein synthesis rate. Maintain strict intra-workout hydration to prevent cramping and renal strain." : 
        "Drink 500ml of water before every meal to increase satiety. Use vinegar-based dressings to stabilize blood glucose.";

    return { cals: tdee, p, c, f, meals, stack, water, sodiumMg, potassiumMg, magnesiumMg, intraCarbs, mpsBadgeText, tier, activeStackName, notes };
}

function getMealDesc(time, proteinTarget) {
    const meatFactor = Math.round(proteinTarget * 3.3);
    const eggCount = Math.max(2, Math.round(proteinTarget / 6));
    const wheyScoop = Math.max(1, Math.round(proteinTarget / 25));
    
    const diet = nutritionData.diet;
    if (diet === 'keto') {
        if (time === 'breakfast') return `${eggCount} Whole Eggs scrambled in Ghee, 100g Smoked Salmon, Black Coffee.`;
        if (time === 'lunch') return `${meatFactor}g Chicken Thighs (with skin), Broccoli with melted Cheddar, Macadamia nuts.`;
        if (time === 'snack') return `${wheyScoop} Scoop(s) Isolate with Coconut Milk and 1tbsp MCT Oil.`;
        return `Grass-fed Ribeye (${meatFactor}g), Asparagus in Hollandaise sauce, handful of Pecans.`;
    }
    if (diet === 'carnivore') {
        if (time === 'breakfast') return `${eggCount} Eggs, 100g Bacon, ${Math.round(meatFactor*0.6)}g Ground Beef patties.`;
        if (time === 'lunch') return `Large T-Bone Steak seasoned only with Sea Salt. 20g Beef Suet.`;
        if (time === 'snack') return `Pork Rinds or 2 slices of Liver (Nutrient density).`;
        return `${meatFactor}g of Ground Lamb or Ribeye. Hydrate with sparkling mineral water.`;
    }
    if (diet === 'vegan') {
        if (time === 'breakfast') return `Chickpea Flour Omelette with Mushrooms, Spinach, and 1 slice Sourdough.`;
        if (time === 'lunch') return `Lentil Pasta with Nutritional Yeast, Walnut-Pesto, and roasted Zucchini.`;
        if (time === 'snack') return `${wheyScoop} Scoop(s) Vegan Protein with mixed Berries and Soy Milk.`;
        return `Crispy Tempeh (${Math.round(meatFactor*0.8)}g), Brown Rice, Avocado, and steamed Broccoli with Lemon.`;
    }
    if (time === 'breakfast') return `Cream of Rice with ${wheyScoop} scoop(s) Whey, 50g Blueberries, 20g Almond Butter.`;
    if (time === 'lunch') return `${meatFactor}g Lean Beef Mince, 250g White Rice, side of Kimchi for digestion.`;
    if (time === 'snack') return `Greek Yogurt (0%), 1 Apple, 30g Walnuts.`;
    return `${meatFactor}g Chicken Breast, 150g Sweet Potato, large Asparagus portion, 10g Olive Oil.`;
}

window.saveDietToVault = async function(cals, p, c, f) {
    const title = `${nutritionData.goal.toUpperCase()}_OPTIMIZER_${nutritionData.diet.toUpperCase()}`;
    const dietData = {
        id: 'diet_' + Date.now(),
        title: title,
        timestamp: new Date().toISOString(),
        type: 'DIET',
        cals, p, c, f,
        goal: nutritionData.goal,
        anabolicTier: nutritionData.anabolicTier || 'auto',
        cadence: nutritionData.cadence === 'if' ? '16:8 Fasting' : 'Standard',
        content: `<p><strong>${cals} kcal/day</strong> &bull; Protein: <strong>${p}g</strong> &bull; Carbs: <strong>${c}g</strong> &bull; Fat: <strong>${f}g</strong> &bull; ${escapeHtml(nutritionData.cadence === 'if' ? '16:8 Fasting' : 'Standard')}</p>`
    };

    const ok = await saveVaultRecord(dietData);
    if (ok) showNotify("DIET_PROTOCOL_SAVED: Saved to Research Vault.", 'success');
};


// Lab Verifier / COA View
function loadLabVerifierView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if(document.getElementById('lab-nav-btn')) document.getElementById('lab-nav-btn').classList.add('active');
    document.getElementById('current-category').innerText = "LAB VERIFIER";

    const mount = document.getElementById('article-mount');
    
    mount.innerHTML = `
        <div class="lab-verifier-view">
            <div class="lab-header">
                <h2><i class="fas fa-microscope"></i> ECLIPSE ANALYTICS // BATCH_VERIFICATION</h2>
                <p>Generate a certified Lab Report (COA) for any substance in the biotech databank.</p>
            </div>

            <div class="lab-controls">
                <select id="lab-item-select">
                    <option value="">-- SELECT SUBSTANCE --</option>
                    ${WIKI_DATA.map(item => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('')}
                </select>
                <button class="cyber-btn" onclick="generateCOA()" style="margin: 0; width: 230px; border-color: #00ff00; color: #00ff00;">GENERATE_LAB_REPORT</button>
            </div>

            <div id="coa-output" class="coa-output-container">
                <div class="coa-placeholder">SELECT PARAMETERS TO INITIALIZE ASSAY...</div>
            </div>
        </div>
    `;
}

window.generateCOA = function() {
    const id = document.getElementById('lab-item-select').value;
    if(!id) return;

    const item = WIKI_DATA.find(d => d.id === id);
    const output = document.getElementById('coa-output');
    
    const batchId = "ECL-" + Math.floor(Math.random()*10000) + "-X" + (Math.random()*10).toFixed(0);
    const purity = (98.5 + Math.random()*1.4).toFixed(2);

    output.innerHTML = `
        <div class="coa-document">
            <div class="coa-header">
                <div class="coa-logo">ECLIPSE_ANALYTICS</div>
                <div class="coa-title">CERTIFICATE OF ANALYSIS</div>
            </div>

            <div class="coa-meta-grid">
                <div class="meta-box"><span>SUBSTANCE:</span> <strong>${item.name.toUpperCase()}</strong></div>
                <div class="meta-box"><span>BATCH_ID:</span> <strong>${batchId}</strong></div>
                <div class="meta-box"><span>TEST_DATE:</span> <strong>${new Date().toLocaleDateString()}</strong></div>
                <div class="meta-box"><span>STATUS:</span> <strong style="color: #00ff00;">PASS</strong></div>
            </div>

            <table class="coa-table">
                <thead>
                    <tr>
                        <th>PARAMETER</th>
                        <th>SPECIFICATION</th>
                        <th>RESULT</th>
                        <th>METHOD</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>IDENTIFICATION</td>
                        <td>Matches Standard</td>
                        <td>Confirmed</td>
                        <td>FTIR / HPLC</td>
                    </tr>
                    <tr>
                        <td>PURITY (ASSAY)</td>
                        <td>≥ 98.00%</td>
                        <td style="color: #00ff00; font-weight: 700;">${purity}%</td>
                        <td>HPLC-UV</td>
                    </tr>
                    <tr>
                        <td>HEAVY METALS</td>
                        <td>< 1.0 ppm</td>
                        <td>0.12 ppm</td>
                        <td>ICP-MS</td>
                    </tr>
                    <tr>
                        <td>BACTERIAL ENDOTOXINS</td>
                        <td>< 0.5 EU/ml</td>
                        <td>Negative</td>
                        <td>LAL Test</td>
                    </tr>
                </tbody>
            </table>

            <div class="coa-hplc-section">
                <h3>SIMULATED HPLC CHROMATOGRAM</h3>
                <div class="hplc-chart">
                    <div class="hplc-peak" style="left: 45%; height: 90%;"></div>
                    <div class="hplc-peak small" style="left: 10%; height: 5%;"></div>
                    <div class="hplc-peak small" style="left: 80%; height: 3%;"></div>
                    <div class="hplc-baseline"></div>
                </div>
            </div>

            <div class="coa-footer">
                <div class="signature">
                    <svg viewBox="0 0 160 42" style="height: 32px; width: 140px; opacity: 0.75; stroke: #00f0ff; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; display: block; margin: 0 auto 4px auto;"><path d="M12 30 C 26 12, 34 6, 42 24 C 47 34, 53 14, 64 22 C 72 28, 82 16, 96 20 C 108 22, 120 15, 142 18 M 38 27 L 92 26 M 102 30 C 114 22, 130 35, 146 24"/></svg>
                    <p>DR. ARIS KALE (HEAD OF ANALYTICS)</p>
                </div>
                <div class="btn-group">
                    <button class="cyber-btn" onclick="window.print()" style="margin: 0; padding: 5px 15px; font-size: 10px; border-color: #666; color: #666;">PRINT_EXPORT</button>
                    <div class="stamp">OFFICIAL_VERIFIED</div>
                </div>
            </div>
            </div>
        </div>
    `;
}

// --- Three.js Hologram Engine (High-Fidelity Cyberpunk Hologram v2.0) ---
let holoScene, holoCamera, holoRenderer, holoMesh, holoRequestID;
let holoCamZoom = 6.0;

window.resetHoloOrientation = function() {
    holoCamZoom = 6.0;
    if (holoCamera) holoCamera.position.set(0, 1.2, 6.0);
    if (holoMesh) {
        holoMesh.rotation.x = 0;
        holoMesh.rotation.y = 0;
    }
};

// --- Hologram Dynamic Canvas Label Generators ---
function getVialLabelCanvas() {
    if (window._holoVialCanvas) return window._holoVialCanvas;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Deep matte pharmaceutical slate background
    const bgGrad = ctx.createLinearGradient(0, 0, 1024, 0);
    bgGrad.addColorStop(0, '#070b12');
    bgGrad.addColorStop(0.5, '#0e1724');
    bgGrad.addColorStop(1, '#070b12');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // High-tech Cyan/Crimson Border Framing
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(16, 16, 992, 480);

    ctx.strokeStyle = 'rgba(255, 23, 68, 0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, 972, 460);

    // Top Category Header Banner
    ctx.fillStyle = '#ff1744';
    ctx.fillRect(36, 36, 280, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('STERILE INJECTABLE', 50, 53);

    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('USP GRADE • 10 mL', 336, 53);

    // Main Brand Name
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 48px "Segoe UI", Roboto, sans-serif';
    ctx.fillText('ECLIPSE BIOTECH', 42, 115);

    // Compound Name
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 36px "Segoe UI", Roboto, sans-serif';
    ctx.fillText('TESTOSTERONE CYPIONATE', 42, 168);

    // Concentration Badge
    ctx.fillStyle = 'rgba(0, 240, 255, 0.15)';
    ctx.fillRect(42, 195, 300, 52);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 195, 300, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px monospace';
    ctx.fillText('250 mg / mL', 60, 222);

    // Administration Note
    ctx.fillStyle = '#9cb3c9';
    ctx.font = '16px "Segoe UI", Roboto, sans-serif';
    ctx.fillText('FOR INTRAMUSCULAR INJECTION ONLY', 42, 278);
    ctx.fillText('MULTIPLE DOSE VIAL • SESAME OIL VEHICLE', 42, 304);

    // Warning Tag
    ctx.fillStyle = 'rgba(255, 23, 68, 0.2)';
    ctx.fillRect(42, 330, 420, 30);
    ctx.fillStyle = '#ff4d6d';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('WARNING: PROTECT FROM LIGHT • 20°-25°C', 52, 345);

    // Micro QR / Chip Verification Matrix
    ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
    ctx.fillRect(520, 195, 170, 165);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(520, 195, 170, 165);
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('BIO-TAG VERIFIED', 532, 218);
    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
            if ((r + c * 3) % 2 === 0) {
                ctx.fillStyle = ((r + c) % 3 === 0) ? '#ff1744' : '#00f0ff';
                ctx.fillRect(535 + c * 26, 235 + r * 20, 18, 14);
            }
        }
    }

    // Barcode Block on the Right Side
    const bcX = 760;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bcX - 20, 50, 220, 390);

    // Draw realistic barcode lines
    ctx.fillStyle = '#000000';
    const barWidths = [4, 2, 6, 2, 4, 8, 2, 4, 2, 6, 4, 2, 8, 4, 2, 6, 2, 4, 6, 2, 4, 8, 4, 2, 6, 2, 4, 2, 8, 4, 2];
    let curBx = bcX;
    for (let i = 0; i < barWidths.length && curBx < bcX + 180; i++) {
        if (i % 2 === 0) {
            ctx.fillRect(curBx, 70, barWidths[i], 220);
        }
        curBx += barWidths[i] + 2;
    }

    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('(01) 0038942001', bcX + 90, 315);
    ctx.font = '13px monospace';
    ctx.fillText('LOT #8942-X7', bcX + 90, 345);
    ctx.fillText('EXP 12/2028', bcX + 90, 370);
    ctx.textAlign = 'left';

    // Lower Footer
    ctx.fillStyle = '#4a627a';
    ctx.font = '12px monospace';
    ctx.fillText('ECLIPSE PHARMACEUTICALS LLC • SAN DIEGO, CA • RX ONLY', 42, 440);

    window._holoVialCanvas = canvas;
    return canvas;
}

window.holoAutoRotate = true;
window.holoWireframe = false;

window.toggleHoloSpin = function() {
    window.holoAutoRotate = !window.holoAutoRotate;
    const btn = document.getElementById('holo-spin-btn');
    if (btn) btn.classList.toggle('active-util', window.holoAutoRotate);
};

window.toggleHoloWireframe = function() {
    window.holoWireframe = !window.holoWireframe;
    const btn = document.getElementById('holo-wire-btn');
    if (btn) btn.classList.toggle('active-util', window.holoWireframe);
    if (holoMesh) {
        holoMesh.traverse(child => {
            if (child.isMesh && child.material) {
                if (child.userData.origWire === undefined) {
                    child.userData.origWire = !!child.material.wireframe;
                }
                child.material.wireframe = window.holoWireframe ? true : child.userData.origWire;
            }
        });
    }
};

function initHologram(type) {
    type = type || 'molecule';
    const container = document.getElementById('hologram-canvas-container');
    if (!container) return;
    window.cleanupHologram();

    const label = document.getElementById('holo-mesh-label');
    if (label) label.textContent = type.toUpperCase();
    document.querySelectorAll('.holo-mode-btn').forEach(btn => {
        const txt = btn.textContent.trim().toLowerCase();
        btn.classList.toggle('active', txt === type || (type === 'molecule' && txt === 'mol') || (type === 'pill' && txt === 'capsule'));
    });

    holoScene = new THREE.Scene();

    const w = container.offsetWidth || 300;
    const h = container.offsetHeight || 220;
    holoCamera = new THREE.PerspectiveCamera(40, w / h, 0.1, 1000);
    holoCamera.position.set(0, 1.2, holoCamZoom);
    holoCamera.lookAt(0, 0, 0);

    holoRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    holoRenderer.setSize(w, h);
    holoRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(holoRenderer.domElement);

    if (typeof ResizeObserver !== 'undefined') {
        window._holoResizeObserver = new ResizeObserver(() => {
            if (!holoRenderer || !holoCamera || !container) return;
            const nw = container.offsetWidth;
            const nh = container.offsetHeight;
            if (nw > 0 && nh > 0) {
                holoCamera.aspect = nw / nh;
                holoCamera.updateProjectionMatrix();
                holoRenderer.setSize(nw, nh);
            }
        });
        window._holoResizeObserver.observe(container);
    }

    // Dynamic Multi-Source Cyberpunk Lighting
    holoScene.add(new THREE.AmbientLight(0x306080, 2.0));
    
    const keyLight = new THREE.PointLight(0x00f0ff, 4.5, 30);
    keyLight.position.set(3.5, 4, 3.5);
    holoScene.add(keyLight);

    const fillLight = new THREE.PointLight(0xb5ff4d, 2.5, 25);
    fillLight.position.set(-3.5, -1, 3);
    holoScene.add(fillLight);

    const rimLight = new THREE.PointLight(0xff1744, 3.0, 25);
    rimLight.position.set(0, -3.5, -4);
    holoScene.add(rimLight);

    const group = new THREE.Group();

    // Helper: Create 3D Cylindrical Bond
    function createBond(p1, p2, radius, colorHex, opacityVal) {
        const v1 = new THREE.Vector3(p1[0], p1[1], p1[2]);
        const v2 = new THREE.Vector3(p2[0], p2[1], p2[2]);
        const dir = new THREE.Vector3().subVectors(v2, v1);
        const len = dir.length();
        const geom = new THREE.CylinderGeometry(radius, radius, len, 10);
        const mat = new THREE.MeshPhongMaterial({
            color: colorHex || 0x00f0ff,
            emissive: (colorHex || 0x00f0ff),
            emissiveIntensity: 0.25,
            specular: 0xffffff,
            shininess: 110,
            transparent: true,
            opacity: opacityVal || 0.8
        });
        const mesh = new THREE.Mesh(geom, mat);
        const mid = new THREE.Vector3().addVectors(v1, v2).multiplyScalar(0.5);
        mesh.position.copy(mid);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        return mesh;
    }

    // Pedestal Emitter Base
    const pedestalGroup = new THREE.Group();
    const baseGeo = new THREE.CylinderGeometry(2.3, 2.5, 0.08, 48);
    const baseMat = new THREE.MeshPhongMaterial({ color: 0x00f0ff, emissive: 0x001522, transparent: true, opacity: 0.25, shininess: 100 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -2.2;
    pedestalGroup.add(base);

    // Counter-Rotating Telemetry Laser Rings
    const ring1 = new THREE.Mesh(
        new THREE.TorusGeometry(2.4, 0.02, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.55 })
    );
    ring1.rotation.x = Math.PI / 2; ring1.position.y = -2.16;
    ring1.userData.spinSpeed = 0.006;
    pedestalGroup.add(ring1);

    const ring2 = new THREE.Mesh(
        new THREE.TorusGeometry(1.85, 0.018, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0xb5ff4d, transparent: true, opacity: 0.4 })
    );
    ring2.rotation.x = Math.PI / 2; ring2.position.y = -2.15;
    ring2.userData.spinSpeed = -0.009;
    pedestalGroup.add(ring2);

    // Holographic Grid Lines on Base
    for (let gi = -2.0; gi <= 2.0; gi += 0.5) {
        const pts1 = [new THREE.Vector3(gi, -2.14, -2.1), new THREE.Vector3(gi, -2.14, 2.1)];
        const pts2 = [new THREE.Vector3(-2.1, -2.14, gi), new THREE.Vector3(2.1, -2.14, gi)];
        const gMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.08 });
        pedestalGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts1), gMat));
        pedestalGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts2), gMat));
    }
    group.add(pedestalGroup);

    // Vertical Scanner Ring
    const scanRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.9, 0.025, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.6 })
    );
    scanRing.rotation.x = Math.PI / 2;
    scanRing.userData.scan = true;
    group.add(scanRing);

    // Ambient floating dust particles
    for (let i = 0; i < 40; i++) {
        const p = new THREE.Mesh(
            new THREE.SphereGeometry(0.015 + Math.random() * 0.02, 6, 6),
            new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xb5ff4d : 0x00f0ff, transparent: true, opacity: 0.35 + Math.random() * 0.45 })
        );
        p.position.set((Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 3.5, (Math.random() - 0.5) * 4.5);
        p.userData.drift = { spd: 0.001 + Math.random() * 0.003, off: Math.random() * 6.28 };
        group.add(p);
    }

    // ─────────────────────────────────────────────────────────────
    // MODEL 1: MOLECULE (Authentic 4-Ring Gonane Steroid Backbone)
    // ─────────────────────────────────────────────────────────────
    if (type === 'molecule') {
        const molGroup = new THREE.Group();
        
        // 21-atom steroid nucleus (centered)
        const steroidAtoms = [
            // Ring A
            { id: 'C1',  p: [-2.67, -0.63, 0.01],  c: 0x00f0ff, r: 0.24 },
            { id: 'C2',  p: [-3.07, -1.83, -0.04], c: 0x00f0ff, r: 0.24 },
            { id: 'C3',  p: [-2.27, -2.83, -0.19], c: 0x00f0ff, r: 0.26 },
            { id: 'O3',  p: [-2.67, -3.93, -0.29], c: 0xff1744, r: 0.32 }, // Carbonyl =O
            { id: 'C4',  p: [-1.07, -2.63, -0.29], c: 0x00f0ff, r: 0.24 },
            { id: 'C5',  p: [-0.67, -1.33, -0.19], c: 0x00f0ff, r: 0.26 },
            { id: 'C10', p: [-1.47, -0.33, -0.09], c: 0x00f0ff, r: 0.26 },
            { id: 'C19', p: [-1.57, 0.77, 0.66],   c: 0xffaa00, r: 0.28 }, // C19 methyl
            
            // Ring B
            { id: 'C6',  p: [0.53, -1.13, -0.34],  c: 0x00f0ff, r: 0.24 },
            { id: 'C7',  p: [0.93, 0.07, -0.24],   c: 0x00f0ff, r: 0.24 },
            { id: 'C8',  p: [0.13, 1.07, -0.09],   c: 0x00f0ff, r: 0.26 },
            { id: 'C9',  p: [-1.07, 0.87, -0.14],  c: 0x00f0ff, r: 0.26 },
            
            // Ring C
            { id: 'C11', p: [-0.67, 2.07, 0.01],   c: 0x00f0ff, r: 0.24 },
            { id: 'C12', p: [0.53, 2.27, 0.11],    c: 0x00f0ff, r: 0.24 },
            { id: 'C13', p: [1.33, 1.27, 0.01],    c: 0x00f0ff, r: 0.28 },
            { id: 'C18', p: [1.53, 2.07, 1.06],    c: 0xffaa00, r: 0.28 }, // C18 methyl
            { id: 'C14', p: [0.93, 0.27, -0.09],   c: 0x00f0ff, r: 0.26 },
            
            // Ring D
            { id: 'C15', p: [2.13, -0.43, -0.19],  c: 0x00f0ff, r: 0.24 },
            { id: 'C16', p: [3.13, 0.37, -0.04],   c: 0x00f0ff, r: 0.24 },
            { id: 'C17', p: [2.63, 1.57, 0.11],    c: 0x00f0ff, r: 0.26 },
            { id: 'O17', p: [3.43, 2.47, 0.26],    c: 0x00ffaa, r: 0.30 }  // 17-OH
        ];

        const atomMap = {};
        steroidAtoms.forEach(a => {
            atomMap[a.id] = a.p;
            // Dual-layer atom sphere: Core + Emissive Shell
            const coreGeo = new THREE.SphereGeometry(a.r * 0.9, 24, 24);
            const coreMat = new THREE.MeshPhongMaterial({
                color: a.c,
                emissive: a.c,
                emissiveIntensity: 0.35,
                specular: 0xffffff,
                shininess: 120
            });
            const coreMesh = new THREE.Mesh(coreGeo, coreMat);
            coreMesh.position.set(a.p[0], a.p[1], a.p[2]);
            molGroup.add(coreMesh);

            const haloGeo = new THREE.SphereGeometry(a.r * 1.5, 12, 12);
            const haloMat = new THREE.MeshBasicMaterial({ color: a.c, transparent: true, opacity: 0.15 });
            const haloMesh = new THREE.Mesh(haloGeo, haloMat);
            haloMesh.position.set(a.p[0], a.p[1], a.p[2]);
            molGroup.add(haloMesh);
        });

        // Covalent Bonds
        const bonds = [
            ['C1', 'C2'], ['C2', 'C3'], ['C3', 'C4'], ['C4', 'C5'], ['C5', 'C10'], ['C10', 'C1'],
            ['C10', 'C19'],
            ['C5', 'C6'], ['C6', 'C7'], ['C7', 'C8'], ['C8', 'C9'], ['C9', 'C10'],
            ['C8', 'C14'], ['C9', 'C11'], ['C11', 'C12'], ['C12', 'C13'], ['C13', 'C14'],
            ['C13', 'C18'],
            ['C13', 'C17'], ['C14', 'C15'], ['C15', 'C16'], ['C16', 'C17'],
            ['C17', 'O17']
        ];

        bonds.forEach(([id1, id2]) => {
            if (atomMap[id1] && atomMap[id2]) {
                molGroup.add(createBond(atomMap[id1], atomMap[id2], 0.05, 0x00f0ff, 0.85));
            }
        });

        // Double Bond for C3=O3
        if (atomMap['C3'] && atomMap['O3']) {
            const p1 = atomMap['C3'], p2 = atomMap['O3'];
            const off = 0.06;
            molGroup.add(createBond([p1[0] + off, p1[1], p1[2]], [p2[0] + off, p2[1], p2[2]], 0.035, 0xff1744, 0.9));
            molGroup.add(createBond([p1[0] - off, p1[1], p1[2]], [p2[0] - off, p2[1], p2[2]], 0.035, 0xff1744, 0.9));
        }

        // Surrounding Holographic Orbital Telemetry Rings
        const orb1 = new THREE.Mesh(
            new THREE.TorusGeometry(2.8, 0.015, 8, 80),
            new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.35 })
        );
        orb1.rotation.x = Math.PI / 3; orb1.rotation.y = Math.PI / 6;
        molGroup.add(orb1);

        const orb2 = new THREE.Mesh(
            new THREE.TorusGeometry(2.5, 0.015, 8, 80),
            new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.25 })
        );
        orb2.rotation.x = -Math.PI / 4; orb2.rotation.z = Math.PI / 4;
        molGroup.add(orb2);

        molGroup.scale.set(0.72, 0.72, 0.72);
        group.add(molGroup);
    }

    // ─────────────────────────────────────────────────────────────
    // MODEL 2: PILL (High-Gloss Dual-Tone Nanotech Capsule v2.1)
    // ─────────────────────────────────────────────────────────────
    else if (type === 'pill') {
        const pillGroup = new THREE.Group();
        pillGroup.rotation.z = 0.36;
        pillGroup.rotation.x = 0.15;

        // Top Half (Cap): Cyber-Cyan Translucent Gel
        const capGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.15, 36, 1, true);
        const capMat = new THREE.MeshPhongMaterial({
            color: 0x00f0ff,
            emissive: 0x002c38,
            emissiveIntensity: 0.35,
            specular: 0xffffff,
            shininess: 170,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
            side: THREE.FrontSide
        });
        const capMesh = new THREE.Mesh(capGeo, capMat);
        capMesh.position.y = 0.575;
        pillGroup.add(capMesh);

        const capDomeGeo = new THREE.SphereGeometry(0.75, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2);
        const capDome = new THREE.Mesh(capDomeGeo, capMat);
        capDome.position.y = 1.15;
        pillGroup.add(capDome);

        // Bottom Half (Body): Vivid Electric-Crimson Shell
        const bodyGeo = new THREE.CylinderGeometry(0.74, 0.74, 1.25, 36, 1, true);
        const bodyMat = new THREE.MeshPhongMaterial({
            color: 0xff003c,
            emissive: 0x3d0010,
            specular: 0xffaacc,
            shininess: 140,
            transparent: false,
            opacity: 1.0
        });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = -0.625;
        pillGroup.add(bodyMesh);

        const bodyDomeGeo = new THREE.SphereGeometry(0.74, 36, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
        const bodyDome = new THREE.Mesh(bodyDomeGeo, bodyMat);
        bodyDome.position.y = -1.25;
        pillGroup.add(bodyDome);

        // Compacted Micro-Powder Bed inside Crimson Body
        const powderBed = new THREE.Mesh(
            new THREE.CylinderGeometry(0.68, 0.68, 0.55, 24),
            new THREE.MeshPhongMaterial({ color: 0x80001e, emissive: 0x220008, shininess: 30 })
        );
        powderBed.position.y = -0.92;
        pillGroup.add(powderBed);

        // Active Nanotech Center Core (Pulsing Octahedron)
        const coreGeo = new THREE.OctahedronGeometry(0.28, 0);
        const coreMat = new THREE.MeshPhongMaterial({
            color: 0xb5ff4d,
            emissive: 0x55aa00,
            emissiveIntensity: 0.6,
            wireframe: true
        });
        const activeCore = new THREE.Mesh(coreGeo, coreMat);
        activeCore.userData.corePulse = true;
        pillGroup.add(activeCore);

        // 85 Multi-Color Floating Nano-Pellets in Top Translucent Dome
        for (let i = 0; i < 85; i++) {
            const sz = 0.024 + Math.random() * 0.032;
            const pColors = [0xffd700, 0x00f0ff, 0xffffff, 0xff1744];
            const pColor = pColors[i % pColors.length];
            const pellet = new THREE.Mesh(
                new THREE.SphereGeometry(sz, 8, 8),
                new THREE.MeshPhongMaterial({ color: pColor, emissive: pColor, emissiveIntensity: 0.35, shininess: 140 })
            );
            const r = 0.52 * Math.sqrt(Math.random());
            const th = Math.random() * Math.PI * 2;
            const y = 0.08 + Math.random() * 1.38;
            pellet.position.set(r * Math.cos(th), y, r * Math.sin(th));
            pellet.userData.pDrift = { off: Math.random() * 6.28, spd: 0.001 + Math.random() * 0.002 };
            pillGroup.add(pellet);
        }

        group.add(pillGroup);
    }

    // ─────────────────────────────────────────────────────────────
    // MODEL 3: VIAL (Pharmaceutical 10mL Injectable Borosilicate Ampoule v2.1)
    // ─────────────────────────────────────────────────────────────
    else if (type === 'vial') {
        const vialGroup = new THREE.Group();

        // Borosilicate Glass Outer Cylinder
        const bodyGeo = new THREE.CylinderGeometry(0.74, 0.74, 2.05, 36, 1, true);
        const glassMat = new THREE.MeshPhongMaterial({
            color: 0x00f0ff,
            emissive: 0x001420,
            specular: 0xffffff,
            shininess: 180,
            transparent: true,
            opacity: 0.32,
            depthWrite: false
        });
        const bodyMesh = new THREE.Mesh(bodyGeo, glassMat);
        bodyMesh.position.y = 0.08;
        vialGroup.add(bodyMesh);

        // Thick Glass Base Disc
        const baseDisc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.74, 0.74, 0.14, 36),
            glassMat
        );
        baseDisc.position.y = -0.92;
        vialGroup.add(baseDisc);

        // Outer Base Rim Bevel
        const baseRim = new THREE.Mesh(
            new THREE.TorusGeometry(0.70, 0.045, 16, 36),
            glassMat
        );
        baseRim.rotation.x = Math.PI / 2;
        baseRim.position.y = -0.92;
        vialGroup.add(baseRim);

        // Concave Push-Up Dimple (authentic vial base indentation)
        const pushUp = new THREE.Mesh(
            new THREE.SphereGeometry(0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
            glassMat
        );
        pushUp.position.y = -0.98;
        vialGroup.add(pushUp);

        // Inner Glass Cavity (1.2mm realistic wall thickness)
        const innerCavity = new THREE.Mesh(
            new THREE.CylinderGeometry(0.66, 0.66, 2.0, 36, 1, true),
            new THREE.MeshPhongMaterial({
                color: 0x00f0ff,
                emissive: 0x000c14,
                specular: 0xffffff,
                shininess: 140,
                transparent: true,
                opacity: 0.20,
                depthWrite: false
            })
        );
        innerCavity.position.y = 0.08;
        vialGroup.add(innerCavity);

        // Tapered Glass Shoulder
        const shldrGeo = new THREE.CylinderGeometry(0.40, 0.74, 0.42, 36, 1, true);
        const shldr = new THREE.Mesh(shldrGeo, glassMat);
        shldr.position.y = 1.28;
        vialGroup.add(shldr);

        // Glass Neck Cylinder
        const neckGeo = new THREE.CylinderGeometry(0.40, 0.40, 0.28, 36, 1, true);
        const neck = new THREE.Mesh(neckGeo, glassMat);
        neck.position.y = 1.63;
        vialGroup.add(neck);

        // Molded Glass Crown Bead Lip (crimp collar locking bead)
        const crownLip = new THREE.Mesh(
            new THREE.TorusGeometry(0.44, 0.05, 16, 36),
            glassMat
        );
        crownLip.rotation.x = Math.PI / 2;
        crownLip.position.y = 1.77;
        vialGroup.add(crownLip);

        // Crimped Aluminum Seal Collar (Ferrule)
        const crimpGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.38, 36);
        const crimpMat = new THREE.MeshPhongMaterial({
            color: 0xd2e0ed,
            emissive: 0x16222d,
            specular: 0xffffff,
            shininess: 170
        });
        const crimp = new THREE.Mesh(crimpGeo, crimpMat);
        crimp.position.y = 1.94;
        vialGroup.add(crimp);

        // Crimp Indentation Groove
        const crimpGroove = new THREE.Mesh(
            new THREE.TorusGeometry(0.495, 0.02, 12, 36),
            new THREE.MeshPhongMaterial({ color: 0x8fa4b8, specular: 0xffffff, shininess: 100 })
        );
        crimpGroove.rotation.x = Math.PI / 2;
        crimpGroove.position.y = 1.88;
        vialGroup.add(crimpGroove);

        // Molded Flip-Off Plastic Cap
        const flipCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.50, 0.50, 0.08, 36),
            new THREE.MeshPhongMaterial({
                color: 0xff1744,
                emissive: 0x3d0010,
                specular: 0xffaacc,
                shininess: 120
            })
        );
        flipCap.position.y = 2.14;
        vialGroup.add(flipCap);

        // Flip Cap Top Rim Grip
        const capBezel = new THREE.Mesh(
            new THREE.TorusGeometry(0.48, 0.024, 12, 36),
            new THREE.MeshPhongMaterial({ color: 0xff4d6d, specular: 0xffffff, shininess: 140 })
        );
        capBezel.rotation.x = Math.PI / 2;
        capBezel.position.y = 2.18;
        vialGroup.add(capBezel);

        // Chlorobutyl Rubber Injection Septum
        const septumGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.10, 24);
        const septumMat = new THREE.MeshPhongMaterial({ color: 0x1a222a, shininess: 30 });
        const septum = new THREE.Mesh(septumGeo, septumMat);
        septum.position.y = 2.10;
        vialGroup.add(septum);

        // Needle Target Ring
        const targetRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.12, 0.018, 8, 24),
            new THREE.MeshBasicMaterial({ color: 0xff1744 })
        );
        targetRing.rotation.x = Math.PI / 2;
        targetRing.position.y = 2.17;
        vialGroup.add(targetRing);

        // Center Needle Puncture Dimple
        const needleDimple = new THREE.Mesh(
            new THREE.CylinderGeometry(0.028, 0.028, 0.02, 12),
            new THREE.MeshBasicMaterial({ color: 0x05070a })
        );
        needleDimple.position.y = 2.17;
        vialGroup.add(needleDimple);

        // Authentic Multi-Dose Adhesive Pharmaceutical Wrap Label (covers front 240°, rear 120° open)
        const vialCanvas = getVialLabelCanvas();
        const vialLabelTexture = new THREE.CanvasTexture(vialCanvas);
        vialLabelTexture.generateMipmaps = true;
        vialLabelTexture.minFilter = THREE.LinearMipmapLinearFilter;
        vialLabelTexture.wrapS = THREE.ClampToEdgeWrapping;
        vialLabelTexture.wrapT = THREE.ClampToEdgeWrapping;

        const labelGeo = new THREE.CylinderGeometry(0.745, 0.745, 1.35, 48, 1, true, -Math.PI * 0.65, Math.PI * 1.30);
        const labelMat = new THREE.MeshBasicMaterial({
            map: vialLabelTexture,
            side: THREE.DoubleSide
        });
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.position.y = 0.08;
        vialGroup.add(labelMesh);

        // Volumetric Active Injectable Serum
        const serumGeo = new THREE.CylinderGeometry(0.64, 0.64, 1.42, 36);
        const serumMat = new THREE.MeshPhongMaterial({
            color: 0x00f0ff,
            emissive: 0x004466,
            emissiveIntensity: 0.55,
            specular: 0xffffff,
            shininess: 120,
            transparent: true,
            opacity: 0.72
        });
        const serum = new THREE.Mesh(serumGeo, serumMat);
        serum.position.y = -0.21;
        vialGroup.add(serum);

        // Realistic Meniscus Ring
        const meniscusRim = new THREE.Mesh(
            new THREE.TorusGeometry(0.63, 0.022, 16, 36),
            new THREE.MeshPhongMaterial({
                color: 0x00f0ff,
                emissive: 0x00f0ff,
                emissiveIntensity: 0.75,
                transparent: true,
                opacity: 0.85
            })
        );
        meniscusRim.rotation.x = Math.PI / 2;
        meniscusRim.position.y = 0.50;
        vialGroup.add(meniscusRim);

        // Meniscus Surface Top Disc
        const meniscusDisc = new THREE.Mesh(
            new THREE.CircleGeometry(0.63, 36),
            new THREE.MeshPhongMaterial({
                color: 0x00f0ff,
                emissive: 0x004466,
                emissiveIntensity: 0.45,
                specular: 0xffffff,
                shininess: 160,
                transparent: true,
                opacity: 0.80
            })
        );
        meniscusDisc.rotation.x = -Math.PI / 2;
        meniscusDisc.position.y = 0.50;
        vialGroup.add(meniscusDisc);

        // 24 Animated Rising Micro-Bubbles
        for (let b = 0; b < 24; b++) {
            const bub = new THREE.Mesh(
                new THREE.SphereGeometry(0.018 + Math.random() * 0.028, 8, 8),
                new THREE.MeshPhongMaterial({
                    color: 0x00f0ff,
                    emissive: 0x00f0ff,
                    emissiveIntensity: 0.7,
                    transparent: true,
                    opacity: 0.65
                })
            );
            bub.position.set((Math.random() - 0.5) * 0.8, -0.85 + Math.random() * 1.3, (Math.random() - 0.5) * 0.8);
            bub.userData.bub = { spd: 0.002 + Math.random() * 0.004, top: 0.48, btm: -0.88 };
            vialGroup.add(bub);
        }

        // Rear Laser Metric Graduations (Visible through the open glass window)
        for (let g = 0; g < 9; g++) {
            const gy = -0.65 + g * 0.1425;
            const isMajor = g % 2 === 0;
            const len = isMajor ? 0.22 : 0.12;
            const tick = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(-len / 2, gy, -0.742),
                    new THREE.Vector3(len / 2, gy, -0.742)
                ]),
                new THREE.LineBasicMaterial({
                    color: isMajor ? 0x00f0ff : 0x00aacc,
                    transparent: true,
                    opacity: isMajor ? 0.85 : 0.5
                })
            );
            vialGroup.add(tick);
        }

        // Ambient Diagnostic Scanning Ring at Base
        const vScan = new THREE.Mesh(
            new THREE.TorusGeometry(1.2, 0.015, 8, 64),
            new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.35 })
        );
        vScan.rotation.x = Math.PI / 2;
        vScan.position.y = -0.92;
        vialGroup.add(vScan);

        group.add(vialGroup);
    }

    // ─────────────────────────────────────────────────────────────
    // MODEL 4: DNA (Smooth 3D Double Helix & Peptide Matrix)
    // ─────────────────────────────────────────────────────────────
    else if (type === 'dna') {
        const dnaGroup = new THREE.Group();
        const pts1 = [], pts2 = [];
        const turns = 2.4, length = 4.8, radius = 0.95, steps = 80;

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const a = t * Math.PI * 2 * turns;
            const y = (t - 0.5) * length;
            pts1.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
            pts2.push(new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius));
        }

        // Smooth 3D Solid Backbone Tubes
        const curve1 = new THREE.CatmullRomCurve3(pts1);
        const curve2 = new THREE.CatmullRomCurve3(pts2);
        const tubeMat = new THREE.MeshPhongMaterial({
            color: 0x00f0ff,
            emissive: 0x003355,
            emissiveIntensity: 0.35,
            specular: 0xffffff,
            shininess: 120
        });
        const tube1 = new THREE.Mesh(new THREE.TubeGeometry(curve1, 70, 0.045, 10, false), tubeMat);
        const tube2 = new THREE.Mesh(new THREE.TubeGeometry(curve2, 70, 0.045, 10, false), tubeMat);
        dnaGroup.add(tube1, tube2);

        // Base Pair Rungs
        const rungCount = 22;
        const bpColors = [
            [0x00f0ff, 0xff1744], // Cyan - Ruby
            [0xb5ff4d, 0xffaa00]  // Lime - Amber
        ];

        for (let r = 0; r < rungCount; r++) {
            const t = r / (rungCount - 1);
            const a = t * Math.PI * 2 * turns;
            const y = (t - 0.5) * length;
            const p1 = new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
            const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius);
            const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);

            const pairColor = bpColors[r % bpColors.length];
            dnaGroup.add(createBond([p1.x, p1.y, p1.z], [mid.x, mid.y, mid.z], 0.035, pairColor[0], 0.85));
            dnaGroup.add(createBond([mid.x, mid.y, mid.z], [p2.x, p2.y, p2.z], 0.035, pairColor[1], 0.85));

            // Central Hydrogen Bond Node
            const hNode = new THREE.Mesh(
                new THREE.SphereGeometry(0.045, 8, 8),
                new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })
            );
            hNode.position.copy(mid);
            dnaGroup.add(hNode);
        }

        // Orbiting Peptide Amino Clusters
        for (let k = 0; k < 6; k++) {
            const cluster = new THREE.Mesh(
                new THREE.OctahedronGeometry(0.12, 0),
                new THREE.MeshPhongMaterial({ color: 0xb5ff4d, emissive: 0x306000, wireframe: true })
            );
            const angle = (k / 6) * Math.PI * 2;
            cluster.position.set(Math.cos(angle) * 1.5, (k - 2.5) * 0.7, Math.sin(angle) * 1.5);
            cluster.userData.orbit = { a: angle, r: 1.5, spd: 0.015 };
            dnaGroup.add(cluster);
        }

        dnaGroup.rotation.z = Math.PI / 2;
        group.add(dnaGroup);
    }

    holoScene.add(group);
    holoMesh = group;
    if (window.holoWireframe) {
        group.traverse((child) => {
            if (child.isMesh && child.material) {
                child.userData.origWire = !!child.material.wireframe;
                child.material.wireframe = true;
            }
        });
    }

    // ─────────────────────────────────────────────────────────────
    // INTERACTION ENGINE: 3D Orbit Drag, Inertia, Pitch & Zoom
    // ─────────────────────────────────────────────────────────────
    let isDragging = false;
    let prevPointerX = 0, prevPointerY = 0;
    let velX = 0, velY = 0;
    let touchDistance0 = 0;

    container.onmousedown = function(e) {
        isDragging = true;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
        velX = 0; velY = 0;
    };

    window.onmouseup = function() {
        isDragging = false;
    };

    window.onmousemove = function(e) {
        if (!isDragging || !holoMesh) return;
        const dx = e.clientX - prevPointerX;
        const dy = e.clientY - prevPointerY;
        velX = dx * 0.008;
        velY = dy * 0.006;
        holoMesh.rotation.y += velX;
        holoMesh.rotation.x = Math.max(-0.9, Math.min(0.9, holoMesh.rotation.x + velY));
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
    };

    container.ontouchstart = function(e) {
        if (e.touches.length === 1) {
            isDragging = true;
            prevPointerX = e.touches[0].clientX;
            prevPointerY = e.touches[0].clientY;
            velX = 0; velY = 0;
        } else if (e.touches.length === 2) {
            isDragging = false;
            touchDistance0 = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
        }
    };

    window.ontouchend = function() {
        isDragging = false;
    };

    window.ontouchmove = function(e) {
        if (!holoMesh) return;
        if (e.touches.length === 1 && isDragging) {
            const dx = e.touches[0].clientX - prevPointerX;
            const dy = e.touches[0].clientY - prevPointerY;
            velX = dx * 0.008;
            velY = dy * 0.006;
            holoMesh.rotation.y += velX;
            holoMesh.rotation.x = Math.max(-0.9, Math.min(0.9, holoMesh.rotation.x + velY));
            prevPointerX = e.touches[0].clientX;
            prevPointerY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            const delta = (touchDistance0 - dist) * 0.01;
            holoCamZoom = Math.max(3.2, Math.min(8.5, holoCamZoom + delta));
            if (holoCamera) holoCamera.position.z = holoCamZoom;
            touchDistance0 = dist;
        }
    };

    // Mouse Wheel Zoom
    container.onwheel = function(e) {
        e.preventDefault();
        holoCamZoom = Math.max(3.2, Math.min(8.5, holoCamZoom + e.deltaY * 0.005));
        if (holoCamera) holoCamera.position.z = holoCamZoom;
    };

    // ─────────────────────────────────────────────────────────────
    // ANIMATION LOOP: Inertia, Particle Drift, Pulsing Lights
    // ─────────────────────────────────────────────────────────────
    const time0 = Date.now();
    function animate() {
        holoRequestID = requestAnimationFrame(animate);
        if (!holoMesh) return;
        const t = (Date.now() - time0) * 0.001;

        if (!isDragging) {
            velX *= 0.94;
            velY *= 0.94;
            holoMesh.rotation.y += velX;
            holoMesh.rotation.x = Math.max(-0.9, Math.min(0.9, holoMesh.rotation.x + velY));
            if (window.holoAutoRotate !== false && Math.abs(velX) < 0.0005) {
                holoMesh.rotation.y += 0.004; // Smooth idle rotation
            }
        }

        // Gentle levitation float
        holoMesh.position.y = Math.sin(t * 1.4) * 0.08;

        // Dynamic light pulsation
        keyLight.intensity = 4.0 + Math.sin(t * 2.2) * 0.8;
        fillLight.intensity = 2.2 + Math.sin(t * 1.8 + 1.2) * 0.5;

        // Traverse animated components
        holoMesh.traverse(function(child) {
            if (child.userData.spinSpeed) {
                child.rotation.z += child.userData.spinSpeed;
            }
            if (child.userData.scan) {
                child.position.y = Math.sin(t * 1.8) * 1.7;
                child.material.opacity = 0.35 + Math.sin(t * 3.5) * 0.25;
            }
            if (child.userData.drift) {
                child.position.y += Math.sin(t * 2 + child.userData.drift.off) * 0.0008;
            }
            if (child.userData.bub) {
                child.position.y += child.userData.bub.spd;
                child.position.x += Math.sin(t * 3 + child.position.y * 5) * 0.0004;
                if (child.position.y > child.userData.bub.top) child.position.y = child.userData.bub.btm;
            }
            if (child.userData.pDrift) {
                child.position.y += Math.sin(t * 2.5 + child.userData.pDrift.off) * 0.0005;
            }
            if (child.userData.corePulse) {
                child.rotation.x += 0.02;
                child.rotation.y += 0.03;
                child.scale.setScalar(1 + Math.sin(t * 4) * 0.15);
            }
            if (child.userData.orbit) {
                child.userData.orbit.a += child.userData.orbit.spd;
                child.position.x = Math.cos(child.userData.orbit.a) * child.userData.orbit.r;
                child.position.z = Math.sin(child.userData.orbit.a) * child.userData.orbit.r;
                child.rotation.y += 0.02;
            }
        });

        if (holoRenderer && holoScene && holoCamera) {
            holoRenderer.render(holoScene, holoCamera);
        }
    }
    animate();
}

// Biological Heat Map Logic
function updateHeatMap(item) {
    let impact = item.impact;
    
    // Intelligent Fallback Logic across all 19 pharmacological classes
    if (!impact) {
        impact = { brain: 0, heart: 0, liver: 0, kidneys: 0, blood: 0, hair: 0, joints: 0 };
        const cat = item.category;
        if (cat === 'anabolic' || cat === 'sarms' || cat === 'prohormones') {
            impact.blood = 4; impact.heart = 2; impact.hair = 2;
            if (item.folder === 'Oral Anabolics' || item.type === '17aa' || item.type === 'Oral' || cat === 'prohormones') {
                impact.liver = 6; impact.blood = 6;
            }
            if (item.folder === 'Nandrolone Derivatives') impact.brain = 3;
            if (item.id.includes('trenbolone')) {
                impact.brain = 8; impact.heart = 8; impact.kidneys = 6; impact.blood = 7;
            }
        } else if (cat === 'peptides' || cat === 'longevity') {
            if (item.folder === 'Regeneration & Recovery' || item.id.includes('bpc') || item.id.includes('tb500')) impact.joints = -7;
            if (item.folder === 'Metabolism & Fat Loss') impact.blood = 3;
            if (cat === 'longevity') { impact.heart = -3; impact.brain = -3; }
        } else if (cat === 'stimulants' || cat === 'entactogens') {
            impact.brain = 6; impact.heart = 7; impact.blood = 4;
        } else if (cat === 'depressants' || cat === 'opioids' || cat === 'dissociatives') {
            impact.brain = 6; impact.liver = 3; impact.kidneys = 2;
        } else if (cat === 'psychedelics') {
            impact.brain = 5; impact.heart = 2;
        } else if (cat === 'nootropic' || cat === 'antidepressants') {
            impact.brain = cat === 'nootropic' ? -2 : 4;
        } else if (cat === 'corticosteroids') {
            impact.joints = 4; impact.blood = 4; impact.kidneys = 3;
        } else if (cat === 'cannabis') {
            impact.brain = 3; impact.heart = 2;
        } else if (item.type === 'AI') {
            impact.joints = 4;
        }
    }

    const list = document.getElementById('impact-zones-list');
    if (!list) return;

    const zones = [
        { id: 'brain', label: getT('neurological'), val: impact.brain || 0 },
        { id: 'heart', label: getT('cardiovascular'), val: impact.heart || 0 },
        { id: 'liver', label: getT('hepatotoxicity'), val: impact.liver || 0 },
        { id: 'kidneys', label: getT('renal_strain'), val: impact.kidneys || 0 },
        { id: 'blood', label: getT('lipid_stress'), val: impact.blood || 0 },
        { id: 'hair', label: getT('hair_health'), val: impact.hair || 0 },
        { id: 'joints', label: getT('joint_health'), val: impact.joints || 0 }
    ];

    list.innerHTML = zones.map(z => {
        let statusText = getT('status_safe');
        let statusClass = 'status-neutral';
        
        if (z.val > 7) { statusText = getT('status_critical'); statusClass = 'status-critical'; }
        else if (z.val > 4) { statusText = getT('status_elevated'); statusClass = 'status-elevated'; }
        else if (z.val > 0) { statusText = getT('status_monitor'); statusClass = 'status-neutral'; }
        else if (z.val < 0) { statusText = currentLang === 'en' ? 'THERAPEUTIC' : getT('status_safe'); statusClass = 'status-therapeutic'; }

        return `
            <div class="impact-zone-item">
                <div class="zone-label">
                    <span>${z.label}</span>
                    <span class="zone-status ${statusClass}">${statusText}</span>
                </div>
                <div class="impact-bar-bg">
                    <div class="impact-bar-fill" style="width: ${Math.min(100, Math.abs(z.val) * 10)}%; background: ${z.val < 0 ? '#00ffaa' : (z.val > 7 ? 'var(--red)' : (z.val > 4 ? 'orange' : 'var(--accent)'))}"></div>
                </div>
            </div>
        `;
    }).join('');
}

// --- Changelog View ---
function loadChangelogView() {
    window.cleanupHologram();
    if (window.mbnSetActive) window.mbnSetActive('');
    if (window.closeSidebarOnMobile) window.closeSidebarOnMobile();

    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const btn = document.getElementById('logs-nav-btn');
    if (btn) btn.classList.add('active');
    document.getElementById('current-category').innerText = "SYSTEM_LOGS";

    const mount = document.getElementById('article-mount');
    
    const logs = [
        {
            ver: 'v6.0.0',
            date: '2026.12.03',
            title: 'DEEP_OVERHAUL_&_CLINICAL_SUITE_v6',
            desc: 'Major architectural overhaul: Added live Reconstitution & Animated SVG Syringe Lab, 6-hour sub-day PK simulator curves with peak/trough swings, Chart.js PCT ester decay visualization, Command Center Home dashboard with Clinical Suite launcher, collapsible 19-category sidebar, unified Research Vault with JSON backup, fixed Bloodwork presets & female ranges, XSS-hardened AI Cortex, and added Three.js auto-spin/wireframe/ResizeObserver controls.',
            tags: ['MAJOR', 'OVERHAUL', 'CLINICAL', '3D']
        },
        {
            ver: 'v5.6.5',
            date: '2026.11.13',
            title: 'CORE_STABILITY_&_ASSET_REPAIR',
            desc: 'Replaced broken Lab Verifier signature with crisp inline SVG, repaired CSS media-query brace balancing, completed ES/IT i18n keys, and unified notification toasts.',
            tags: ['FIX', 'I18N', 'CSS']
        },
        {
            ver: 'v5.6.4',
            date: '2026.10.17',
            title: '3D_HOLOGRAM_PBR_UPGRADE',
            desc: 'Refined 3D Capsule & Borosilicate Vial shaders, removed sorting artifacts, and added dynamic frosted lot labeling.',
            tags: ['GFX', '3D']
        },
        {
            ver: 'v5.2.1',
            date: '2026.04.27',
            title: 'GOLD_STANDARD_&_DEDUPLICATION',
            desc: 'Deduplicated 200 compound dossiers, added aestheticProfile & physiologicalTargets metadata, and launched BF3 Neural Uplink telemetry.',
            tags: ['DATA', 'UX']
        },
        {
            ver: 'v4.1.0',
            date: '2026.04.26',
            title: 'DATABANK_EXPANSION_&_SEARCH_UPGRADE',
            desc: 'Upgraded search query logic to parse global aliases (esters/aka). Added Antidepressants, Longevity Peptides (MOTS-c, NAD+), GABAergics, and Opioids.',
            tags: ['MAJOR', 'DATA', 'UI']
        }
    ];

    mount.innerHTML = `
        <div class="changelog-view">
            <div class="ai-header">
                <h2><span class="glitch" data-text="SYSTEM UPDATES">SYSTEM UPDATES</span></h2>
                <p>Tracking the evolution of the Eclipse Biotech terminal hardware and software protocols.</p>
            </div>
            
            <div class="timeline">
                ${logs.map(log => `
                    <div class="timeline-item">
                        <div class="timeline-marker"></div>
                        <div class="timeline-content">
                            <div class="log-meta">
                                <span class="log-ver">${log.ver}</span>
                                <span class="log-date">${log.date}</span>
                            </div>
                            <h3 class="log-title">${log.title}</h3>
                            <p class="log-desc">${log.desc}</p>
                            <div class="log-tags">
                                ${log.tags.map(t => `<span class="log-tag">${t}</span>`).join('')}
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

// Logo Kinetic Overhaul
const scrambleTarget = document.getElementById('scramble-target');
const mainLogo = document.getElementById('main-logo');// Ensure all clicks work by re-attaching listeners if needed
document.addEventListener('click', (e) => {
    const target = e.target.closest('[onclick]');
    if (target) {
        const attr = target.getAttribute('onclick');
        if (attr && attr.includes('()')) {
            console.log("ECLIPSE_DEBUG: Click captured on", target.id || target.className);
        }
    }
});

if (mainLogo && scrambleTarget) {
    const chars = '0123456789ABCDEFGHJKLMNOPQRSTUVWXYZ$%&#@!?';
    let isScrambling = false;

    const scramble = () => {
        if (isScrambling) return;
        isScrambling = true;
        
        const original = scrambleTarget.getAttribute('data-text');
        let iteration = 0;
        
        const interval = setInterval(() => {
            scrambleTarget.innerText = original.split('')
                .map((letter, index) => {
                    if (index < iteration) return original[index];
                    return chars[Math.floor(Math.random() * chars.length)];
                })
                .join('');
            
            if (iteration >= original.length) {
                clearInterval(interval);
                isScrambling = false;
            }
            
            iteration += 1 / 3;
        }, 30);
    };

    mainLogo.addEventListener('mouseenter', scramble);
}



// --- Neural Uplink ---
function startNeuralUplink() {
    const mount = document.getElementById('boot-mount');
    const appWindow = document.querySelector('.app-window');
    const initOverlay = document.getElementById('init-trigger-overlay');
    if (!mount) return;

    if (initOverlay) initOverlay.style.display = 'none';
    mount.style.display = 'flex';
    mount.style.opacity = '1';
    mount.style.pointerEvents = 'auto';
    if (appWindow) { appWindow.style.opacity = '0'; appWindow.style.pointerEvents = 'none'; }

    let phase1Fired = false, phase2Fired = false, logIdx = 0;
    let logArea, progBar, progArc, statusText, pctText, corePct, logTimer = null, rafId = null;
    let currentSmoothPct = 0, phase1StartTime = 0;
    const now = new Date();
    const LOG_INTERVAL_MS = 285;
    const RING_CIRC = 263.89;

    const bootLogs = [
        { msg: 'BIOS_HANDSHAKE // SECURE_BOOT_VERIFIED', type: '', sub: 'node-core' },
        { msg: 'LOADING_KERNEL: eclipse_core_v6.0.0.sys', type: '', sub: 'node-core' },
        { msg: 'MOUNTING_ENCRYPTED_VOLUME: /dev/pharma_idx', type: '', sub: 'node-db' },
        { msg: 'INDEXING_PHARMACOLOGY_DB... 200 COMPOUNDS // 18 CLASSES', type: '', sub: 'node-db' },
        { msg: 'INITIALIZING_NEURAL_MESH_INTERFACE', type: '', sub: 'node-core' },
        { msg: 'ESTABLISHING_SYNAPTIC_BRIDGE: PORT 8832', type: '', sub: 'node-core' },
        { msg: 'WARNING: ELEVATED_CLEARANCE_REQUIRED', type: 'warning', sub: 'node-vault' },
        { msg: 'CLEARANCE_GRANTED: OMEGA_LEVEL_ACCESS', type: 'success', sub: 'node-vault' },
        { msg: 'SYNCING_PK_SOLVER_ENGINE... 6H_RESOLUTION', type: '', sub: 'node-db' },
        { msg: 'LOADING_3D_HOLOGRAM_PIPELINE (MOL/CAPSULE/VIAL/DNA)', type: '', sub: 'node-holo' },
        { msg: 'CALIBRATING_RECEPTOR_AFFINITY_MODELS', type: '', sub: 'node-holo' },
        { msg: 'VERIFYING_VAULT_CIPHER_INTEGRITY... OK', type: 'success', sub: 'node-vault' },
        { msg: 'SPAWNING_AI_CORTEX_ENGINE: 8 THREADS', type: '', sub: 'node-core' },
        { msg: 'ARMING_RECON_SYRINGE_AND_PCT_CALCULATORS', type: '', sub: 'node-db' },
        { msg: 'BINDING_BIOMETRIC_SIGNATURE', type: '', sub: 'node-vault' },
        { msg: 'ALL_SUBSYSTEMS_NOMINAL', type: 'success', sub: 'all' },
        { msg: 'NEURAL_UPLINK_ESTABLISHED', type: 'success', sub: 'all' }
    ];

    function setSubsystemState(id, stateLabel, stateClass) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('syncing', 'online');
        if (stateClass) el.classList.add(stateClass);
        const st = el.querySelector('.boot-sub-state');
        if (st) st.textContent = stateLabel;
    }

    function renderSmoothProgress(pctVal) {
        const clamped = Math.max(0, Math.min(100, pctVal));
        if (progBar) progBar.style.transform = 'scaleX(' + (clamped / 100).toFixed(4) + ')';
        if (progArc) progArc.style.strokeDashoffset = (RING_CIRC * (1 - clamped / 100)).toFixed(2);
        const rounded = Math.round(clamped);
        if (pctText) pctText.innerText = rounded + '%';
        if (corePct) corePct.innerText = rounded + '%';
    }

    function tickSmoothProgress(ts) {
        if (!phase1Fired || phase2Fired) return;
        if (!phase1StartTime) phase1StartTime = ts;
        const elapsed = ts - phase1StartTime;
        const logTarget = Math.min(100, (logIdx / bootLogs.length) * 100);
        const timeTarget = Math.min(99, (1 - Math.pow(1 - Math.min(1, elapsed / 5200), 2.2)) * 99);
        const target = Math.max(logTarget, timeTarget);
        currentSmoothPct += (target - currentSmoothPct) * 0.14;
        renderSmoothProgress(currentSmoothPct);
        rafId = requestAnimationFrame(tickSmoothProgress);
    }

    function pushLog() {
        if (!logArea || logIdx >= bootLogs.length) { if (logTimer) clearInterval(logTimer); return; }
        const entry = bootLogs[logIdx];
        const prevActive = logArea.querySelector('.intro-log-line.active-line');
        if (prevActive) prevActive.classList.remove('active-line');
        const line = document.createElement('div');
        line.className = 'intro-log-line active-line' + (entry.type ? ' ' + entry.type : '');
        const ts = new Date(now.getTime() + logIdx * LOG_INTERVAL_MS);
        const timeStr = ts.toTimeString().split(' ')[0] + '.' + String(ts.getMilliseconds()).padStart(3,'0');
        line.innerHTML = '<span class="timestamp">' + timeStr + '</span><span class="boot-cmd-chevron">›</span><span class="boot-msg-text">' + entry.msg + '</span>';
        logArea.appendChild(line);
        logArea.scrollTo({ top: logArea.scrollHeight, behavior: 'smooth' });
        if (statusText) statusText.innerText = entry.msg.split('...')[0].split(':')[0];

        if (entry.sub === 'node-core') setSubsystemState('boot-sub-core', 'ACTIVE', 'online');
        else if (entry.sub === 'node-db') setSubsystemState('boot-sub-db', entry.type === 'success' ? 'READY' : 'SYNCING', entry.type === 'success' ? 'online' : 'syncing');
        else if (entry.sub === 'node-holo') setSubsystemState('boot-sub-holo', 'ONLINE', 'online');
        else if (entry.sub === 'node-vault') setSubsystemState('boot-sub-vault', entry.type === 'success' ? 'VERIFIED' : 'AUTH...', entry.type === 'success' ? 'online' : 'syncing');
        else if (entry.sub === 'all') {
            setSubsystemState('boot-sub-core', 'NOMINAL', 'online');
            setSubsystemState('boot-sub-db', 'READY', 'online');
            setSubsystemState('boot-sub-holo', 'ONLINE', 'online');
            setSubsystemState('boot-sub-vault', 'VERIFIED', 'online');
        }
        logIdx++;
    }

    function startPhase1(v) {
        if (phase1Fired) return; phase1Fired = true;
        const phase0Card = document.getElementById('intro-phase0-card');
        if (phase0Card) phase0Card.classList.add('dissolve-out');
        const stage = document.getElementById('intro-stage-layer') || v;

        const termWrap = document.createElement('div');
        termWrap.className = 'intro-boot-terminal bond-console-enter';
        termWrap.id = 'intro-phase1-card';
        termWrap.innerHTML =
            '<div class="intro-term-header">' +
                '<div class="intro-term-title-group">' +
                    '<span class="boot-live-dot"></span>' +
                    '<span class="boot-title-main">ECLIPSE_KERNEL // BOOT_SEQUENCE</span>' +
                    '<span class="boot-ver-pill">v6.0.0</span>' +
                '</div>' +
                '<div class="intro-term-meta">' +
                    '<span class="boot-cipher-tag">AES-512 · PORT 8832</span>' +
                    '<button type="button" class="boot-skip-btn" id="bootSkipBtn">BYPASS <i class="fas fa-forward"></i></button>' +
                '</div>' +
            '</div>' +
            '<div class="boot-console-grid">' +
                '<div class="intro-log-area" id="intro-log-area"></div>' +
                '<div class="boot-telemetry-rail">' +
                    '<div class="boot-core-ring-wrap">' +
                        '<svg class="boot-core-svg" viewBox="0 0 100 100">' +
                            '<circle class="boot-ring-track" cx="50" cy="50" r="42" />' +
                            '<circle class="boot-ring-progress" id="intro-ring-progress" cx="50" cy="50" r="42" />' +
                            '<circle class="boot-ring-spin" cx="50" cy="50" r="35" />' +
                            '<circle class="boot-ring-inner" cx="50" cy="50" r="28" />' +
                        '</svg>' +
                        '<div class="boot-core-readout">' +
                            '<span class="boot-core-pct" id="intro-core-pct">0%</span>' +
                            '<span class="boot-core-lbl">SYNC</span>' +
                        '</div>' +
                    '</div>' +
                    '<div class="boot-subsystems">' +
                        '<div class="boot-sub-row" id="boot-sub-core"><span>NEURAL_MESH</span><span class="boot-sub-state">WAIT</span></div>' +
                        '<div class="boot-sub-row" id="boot-sub-db"><span>PHARMA_DB</span><span class="boot-sub-state">WAIT</span></div>' +
                        '<div class="boot-sub-row" id="boot-sub-holo"><span>3D_HOLO_GPU</span><span class="boot-sub-state">WAIT</span></div>' +
                        '<div class="boot-sub-row" id="boot-sub-vault"><span>VAULT_AUTH</span><span class="boot-sub-state">WAIT</span></div>' +
                    '</div>' +
                    '<div class="boot-wave-bars"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>' +
                '</div>' +
            '</div>' +
            '<div class="intro-progress-wrap"><div class="intro-progress-bar bond-gpu-bar" id="intro-progress-bar"></div></div>' +
            '<div class="intro-progress-text">' +
                '<span class="boot-status-live"><i class="fas fa-circle-notch fa-spin"></i> <span id="intro-status-text">INITIALIZING_SUBSYSTEMS...</span></span>' +
                '<span class="boot-pct-num" id="intro-pct-text">0%</span>' +
            '</div>';

        stage.appendChild(termWrap);
        logArea = document.getElementById('intro-log-area');
        progBar = document.getElementById('intro-progress-bar');
        progArc = document.getElementById('intro-ring-progress');
        statusText = document.getElementById('intro-status-text');
        pctText = document.getElementById('intro-pct-text');
        corePct = document.getElementById('intro-core-pct');
        const skipBtn = document.getElementById('bootSkipBtn');
        if (skipBtn) {
            skipBtn.onclick = function() {
                startPhase2(v);
            };
        }
        requestAnimationFrame(function() { termWrap.classList.add('active'); });
        rafId = requestAnimationFrame(tickSmoothProgress);
        setTimeout(function() {
            if (phase2Fired) return;
            pushLog();
            logTimer = setInterval(pushLog, LOG_INTERVAL_MS);
        }, 220);
    }

    function startPhase2(v) {
        if (phase2Fired) return; phase2Fired = true;
        if (logTimer) clearInterval(logTimer);
        if (rafId) cancelAnimationFrame(rafId);
        while (logIdx < bootLogs.length) pushLog();
        renderSmoothProgress(100);

        const termCard = document.getElementById('intro-phase1-card');
        if (termCard) termCard.classList.add('dissolve-out');

        const flash = document.createElement('div');
        flash.className = 'intro-access-granted bond-seal-overlay';
        flash.innerHTML =
            '<div class="bond-seal-ring"></div>' +
            '<div class="bond-seal-ring outer"></div>' +
            '<div class="intro-access-text">ACCESS_GRANTED</div>';
        document.body.appendChild(flash);
        setTimeout(function() { flash.remove(); }, 1800);
        setTimeout(function() {
            if (introAudio) {
                const fadeOut = setInterval(function() {
                    if (introAudio.volume > 0.04) introAudio.volume = Math.max(0, introAudio.volume - 0.04);
                    else { clearInterval(fadeOut); introAudio.pause(); bgMusic.play().catch(function(e){}); }
                }, 45);
            } else { bgMusic.play().catch(function(e){}); }
            v.classList.add('fade-out');
            setTimeout(function() {
                mount.classList.add('fade-out');
                mount.style.pointerEvents = 'none';
                if (appWindow) {
                    appWindow.style.transition = 'opacity 0.9s cubic-bezier(0.22, 1, 0.36, 1), filter 0.9s cubic-bezier(0.22, 1, 0.36, 1)';
                    appWindow.style.opacity = '1';
                    appWindow.style.filter = 'blur(0)';
                    appWindow.style.pointerEvents = 'auto';
                }
                setTimeout(function() { mount.style.display = 'none'; initApp(); }, 450);
            }, 850);
        }, 420);
    }

    // ====== PHASE 0: CONTINUOUS 007 CINEMA APERTURE STAGE ======
    mount.innerHTML = '';
    const void0 = document.createElement('div');
    void0.className = 'intro-void bond-cinema-stage';
    void0.innerHTML =
        '<div class="bond-letterbox-top"></div>' +
        '<div class="bond-letterbox-bottom"></div>' +
        '<div class="intro-hex-grid"></div>' +
        '<div class="intro-ambient-halo"></div>' +
        '<div class="bond-iris-backdrop">' +
            '<svg class="bond-iris-svg" viewBox="0 0 600 600">' +
                '<circle class="bond-iris-ring r1" cx="300" cy="300" r="270" />' +
                '<circle class="bond-iris-ring r2" cx="300" cy="300" r="220" />' +
                '<circle class="bond-iris-ring r3" cx="300" cy="300" r="168" />' +
            '</svg>' +
        '</div>' +
        '<div class="intro-scan-sweep"></div>' +
        '<div class="intro-corner tl"></div><div class="intro-corner tr"></div>' +
        '<div class="intro-corner bl"></div><div class="intro-corner br"></div>' +
        '<div class="intro-data-readout left visible-hud">NODE_ADDR: 0x7F3A92<br>CIPHER: AES-512-GCM<br>REGION: EU-WEST-3<br>CLEARANCE: OMEGA</div>' +
        '<div class="intro-data-readout right visible-hud">KERNEL: v6.0.0<br>LATENCY: 4ms<br>UPTIME: 99.97%<br>THREAT_LVL: NULL</div>' +
        '<div class="intro-data-readout bottom-left visible-hud">SESSION: ' + Date.now().toString(16).toUpperCase() + '<br>PROTOCOL: NEURAL_LINK_v6</div>' +
        '<div class="intro-data-readout bottom-right visible-hud">CHAMBER: ECLIPSE_LAB<br>INDEX: 200 COMPOUNDS</div>' +
        '<div class="intro-stage-layer" id="intro-stage-layer">' +
            '<div class="intro-title-wrap bond-title-unfold" id="intro-phase0-card">' +
                '<div class="intro-main-title bond-wordmark" id="introGlitchTitle">ECLIPSE</div>' +
                '<div class="bond-hairline-divider"></div>' +
                '<div style="display:flex;justify-content:center;"><div class="intro-subtitle bond-subtitle">BIOTECH RESEARCH TERMINAL · v6.0</div></div>' +
            '</div>' +
        '</div>';
    mount.appendChild(void0);

    // ====== AUDIO-SYNCED TRIGGERS ======
    if (introAudio) {
        introAudio.volume = bgMusic.volume;
        introAudio.currentTime = 0;
        introAudio.play().catch(function(e){});
        var onTimeUpdate = function() {
            var t = introAudio.currentTime;
            if (t >= 3.0 && !phase1Fired) startPhase1(void0);
            if (t >= 8.5 && !phase2Fired) startPhase2(void0);
        };
        introAudio.addEventListener('timeupdate', onTimeUpdate);
        introAudio.addEventListener('ended', function() {
            introAudio.removeEventListener('timeupdate', onTimeUpdate);
            if (!phase2Fired) startPhase2(void0);
        }, { once: true });
    } else {
        setTimeout(function() { startPhase1(void0); }, 3000);
        setTimeout(function() { startPhase2(void0); }, 8500);
    }
}

function initTrackSelector() {
    var trackToggle = document.getElementById('trackToggle');
    var trackSelector = document.getElementById('trackSelector');
    var trackList = document.getElementById('trackDropdown');
    var activeTrackDisplay = document.getElementById('activeTrackName');
    if (!trackToggle || !trackSelector || !trackList) return;

    trackList.innerHTML = SONG_LIBRARY.map(function(track, i) {
        return '<div class="track-item ' + (i === currentTrackIndex ? 'active' : '') + '" data-idx="' + i + '">' +
            '<div class="track-info"><div class="track-name">' + track.name + '</div>' +
            '<div class="track-artist">' + track.artist + '</div></div></div>';
    }).join('');

    if (activeTrackDisplay) activeTrackDisplay.innerText = SONG_LIBRARY[currentTrackIndex].name;

    // Toggle open/close
    trackToggle.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        trackSelector.classList.toggle('active');
    };

    // Each track item click
    var items = trackList.querySelectorAll('.track-item');
    for (var j = 0; j < items.length; j++) {
        items[j].addEventListener('click', function(e) {
            e.stopPropagation();
            e.preventDefault();
            var idx = parseInt(this.getAttribute('data-idx'));
            if (!isNaN(idx)) window.selectTrack(idx);
            trackSelector.classList.remove('active');
        });
    }

    // Prevent dropdown clicks from closing
    trackList.addEventListener('click', function(e) { e.stopPropagation(); });
}

window.selectTrack = function(index) {
    if (index === currentTrackIndex && !bgMusic.paused) return;
    currentTrackIndex = index;
    localStorage.setItem('eclipse_track_index', currentTrackIndex);
    bgMusic.src = SONG_LIBRARY[index].url;
    initTrackSelector();
    bgMusic.play().then(() => { isAudioInitialized = true; updateAudioUI(); }).catch(e => {
        showNotify(`ERROR: Audio file missing: ${SONG_LIBRARY[index].url}`);
        selectTrack(0);
    });
}

function attachInitListener() {
    const initBtn = document.getElementById('init-btn');
    const overlay = document.getElementById('init-trigger-overlay');
    if (initBtn) {
        initBtn.onclick = () => {
            console.log("ECLIPSE_CORE: Initialization triggered.");
            if (overlay) overlay.style.display = 'none';
            initAudio(true);
            startNeuralUplink();
        };
    }
}

function toggleVisuals() {
    const modal = document.getElementById('visualsModal');
    if (!modal) return;
    const isVisible = modal.classList.contains('active');
    if (isVisible) {
        modal.classList.remove('active');
    } else {
        modal.classList.add('active');
        // Set active button
        document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
        const activeBtn = document.getElementById('m-' + currentParticleMode);
        if (activeBtn) activeBtn.classList.add('active');
        // Set range values
        const densityInput = document.getElementById('particleDensity');
        if (densityInput) densityInput.value = particles.length;
        const speedInput = document.getElementById('particleSpeed');
        if (speedInput) speedInput.value = currentVelocityScale;
    }
}

function changeParticleMode(mode) {
    currentParticleMode = mode;
    localStorage.setItem('eclipse_particle_mode', mode);
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
    const btn = document.getElementById('m-' + mode);
    if (btn) btn.classList.add('active');
    particles.forEach(p => p.resetVelocity());
    showNotify(`ATMOSPHERE_CORE: MODE_SET_TO_${mode.toUpperCase()}`, 2000);
}

function updateParticleSpeed() {
    const input = document.getElementById('particleSpeed');
    if (input) {
        currentVelocityScale = parseFloat(input.value);
        localStorage.setItem('eclipse_velocity_scale', currentVelocityScale);
        particles.forEach(p => p.resetVelocity());
    }
}

function updateVisuals() {
    const scanlines = document.getElementById('toggleScanlines');
    const enabled = scanlines ? scanlines.checked : true;
    localStorage.setItem('eclipse_scanlines', enabled ? '1' : '0');
    document.body.classList.toggle('no-scanlines', !enabled);
    const noiseOverlay = document.getElementById('bf3-noise-overlay');
    if (noiseOverlay) noiseOverlay.style.display = enabled ? '' : 'none';
}

(function restoreVisualPrefs() {
    const savedScan = localStorage.getItem('eclipse_scanlines');
    if (savedScan === '0') {
        document.body.classList.add('no-scanlines');
        const cb = document.getElementById('toggleScanlines');
        if (cb) cb.checked = false;
        const noiseOverlay = document.getElementById('bf3-noise-overlay');
        if (noiseOverlay) noiseOverlay.style.display = 'none';
    }
})();

// Gold Standard: Sidebar stagger animation
function applySidebarStagger() {
    const items = document.querySelectorAll('.sidebar-nav .nav-item-wrapper, .sidebar-nav .nav-category, .sidebar-nav .nav-item:not(.nav-item-wrapper .nav-item)');
    items.forEach((item, i) => {
        item.style.animationDelay = (i * 30) + 'ms';
    });
}

// Gold Standard: Live uptime counter
function startUptimeCounter() {
    const telemetry = document.querySelector('.card-telemetry');
    if (!telemetry) return;
    const startTime = Date.now();
    setInterval(() => {
        const elapsed = Date.now() - startTime;
        const secs = Math.floor(elapsed / 1000);
        const mins = Math.floor(secs / 60);
        const hrs = Math.floor(mins / 60);
        const uptimeStr = String(hrs).padStart(2,'0') + ':' + String(mins%60).padStart(2,'0') + ':' + String(secs%60).padStart(2,'0');
        telemetry.innerText = 'CONNECTED_NODE: 0x882 // LATENCY: ' + (3 + Math.floor(Math.random()*3)) + 'ms // UPTIME: ' + uptimeStr;
    }, 1000);
}

// Gold Standard: Back-to-top visibility
function initBackToTop() {
    const btn = document.getElementById('back-to-top');
    const scrollArea = document.querySelector('.article-scroll-area');
    if (!btn || !scrollArea) return;
    scrollArea.addEventListener('scroll', () => {
        if (scrollArea.scrollTop > 300) btn.classList.add('visible');
        else btn.classList.remove('visible');
    });
    btn.addEventListener('click', () => {
        scrollArea.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

// Gold Standard: Smooth scroll behavior
(function() {
    const scrollArea = document.querySelector('.article-scroll-area');
    if (scrollArea) scrollArea.style.scrollBehavior = 'smooth';
})();

// ==========================================
// MOBILE BOTTOM NAV LOGIC
// ==========================================
window.currentMbnActiveId = 'mbn-home'; // Default home is active

window.mbnSetActive = function(activeId) {
    document.querySelectorAll('.mbn-item').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById(activeId);
    if (activeBtn) activeBtn.classList.add('active');
    
    // Save the last active tab (excluding MENU) so we can restore it when sidebar closes
    if (activeId !== 'mbn-menu') {
        window.currentMbnActiveId = activeId;
    }
};

window.restoreMbnActiveState = function() {
    window.mbnSetActive(window.currentMbnActiveId || '');
};

window.updateSidebarNavState = function() {
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) {
        const isCollapsed = sidebar.classList.contains('collapsed');
        if (!isCollapsed && window.innerWidth <= 1024) {
            window.mbnSetActive('mbn-menu');
        } else {
            window.restoreMbnActiveState();
        }
    }
};

window.closeSidebarOnMobile = function() {
    const sidebar = document.querySelector('.sidebar');
    if (window.innerWidth <= 1024 && sidebar) {
        sidebar.classList.add('collapsed');
        window.updateSidebarNavState();
    }
};

window.mbnOpenSearch = function() {
    mbnSetActive('mbn-search');
    const overlay = document.getElementById('mobile-search-overlay');
    if (overlay) {
        overlay.classList.add('active');
        const input = document.getElementById('mobileSearchInput');
        if (input) {
            setTimeout(() => input.focus(), 100);
        }
    }
}

window.mbnCloseSearch = function() {
    const overlay = document.getElementById('mobile-search-overlay');
    if (overlay) overlay.classList.remove('active');
    
    if (!window.currentActiveItem) {
        mbnSetActive('mbn-home');
    } else {
        window.restoreMbnActiveState();
    }
}

// Hook up mobile search input to render Sidebar Logic
document.addEventListener('DOMContentLoaded', () => {
    const mobileSearchInput = document.getElementById('mobileSearchInput');
    if (mobileSearchInput) {
        mobileSearchInput.addEventListener('input', (e) => {
            const term = e.target.value.toLowerCase();
            const resultsContainer = document.getElementById('mobile-search-results');
            if (!resultsContainer) return;
            
            if (!term) {
                resultsContainer.innerHTML = '<div style="color: var(--muted); padding: 20px; text-align: center; font-family: var(--font-m); font-size: 12px;">ENTER QUERY TO BEGIN...</div>';
                return;
            }

            const results = WIKI_DATA.filter(item => {
                const estersStr = item.esters ? (Array.isArray(item.esters) ? item.esters.join(" ") : item.esters) : "";
                const searchString = (item.name + " " + (item.aka || "") + " " + item.type + " " + item.category + " " + estersStr).toLowerCase();
                return searchString.includes(term);
            }).sort((a,b) => {
                const aS = a.name.toLowerCase().startsWith(term);
                const bS = b.name.toLowerCase().startsWith(term);
                return (aS === bS) ? a.name.localeCompare(b.name) : aS ? -1 : 1;
            });

            if (results.length === 0) {
                resultsContainer.innerHTML = '<div style="color: var(--red); padding: 20px; text-align: center; font-family: var(--font-m); font-size: 12px;">[!] NO MATCH FOUND IN DATABANK</div>';
                return;
            }

            function hlM(text, q) {
                const safe = escapeHtml(text);
                if (!q) return safe;
                const i = text.toLowerCase().indexOf(q);
                if (i === -1) return safe;
                return escapeHtml(text.slice(0,i)) + `<mark class="ac-highlight">${escapeHtml(text.slice(i,i+q.length))}</mark>` + escapeHtml(text.slice(i+q.length));
            }

            resultsContainer.innerHTML = results.map(item => `
                <div class="mobile-search-result-item" onclick="mbnCloseSearch(); loadArticle('${item.id}');">
                    <div class="mobile-search-result-icon">
                        <i class="fas fa-${getCategoryMeta(item.category).icon}" style="color:${getCategoryMeta(item.category).color}"></i>
                    </div>
                    <div class="mobile-sr-body">
                        <div class="mobile-search-result-name">${hlM(item.name, term)}</div>
                        ${item.aka ? `<div class="mobile-sr-aka">${escapeHtml(item.aka.split(',')[0].trim())}</div>` : ''}
                    </div>
                    <div class="mobile-search-result-type">${escapeHtml((item.type || 'DATA').toUpperCase())}</div>
                </div>
            `).join('');
        });
    }
});

// ==========================================
// THEME SWITCHER
// ==========================================
const THEMES = ['cyberpunk', 'clinical', 'hacker', 'blood'];

window.toggleThemePanel = function() {
    const panel = document.getElementById('theme-panel');
    const overlay = document.getElementById('theme-panel-overlay');
    if (!panel) return;
    const isOpen = panel.classList.contains('open');
    if (isOpen) {
        panel.classList.remove('open');
        overlay.classList.remove('open');
    } else {
        panel.classList.add('open');
        overlay.classList.add('open');
        const current = document.documentElement.getAttribute('data-theme') || 'cyberpunk';
        THEMES.forEach(t => {
            const card = document.getElementById('theme-card-' + t);
            if (card) card.classList.toggle('active', t === current);
        });
    }
};

window.applyTheme = function(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eclipse_theme', theme);

    THEMES.forEach(t => {
        const card = document.getElementById('theme-card-' + t);
        if (card) card.classList.toggle('active', t === theme);
    });

    const labels = { cyberpunk: 'CYBERPUNK', clinical: 'CLINICAL_LAB', hacker: 'HACKER_TERMINAL', blood: 'BLOOD_LAB' };
    showNotify(`THEME_ACTIVE: ${labels[theme] || theme.toUpperCase()}`, 'success');
};

// Restore saved theme on boot
(function() {
    const saved = localStorage.getItem('eclipse_theme');
    if (saved && THEMES.includes(saved)) {
        document.documentElement.setAttribute('data-theme', saved);
    } else {
        document.documentElement.setAttribute('data-theme', 'cyberpunk');
    }
})();
