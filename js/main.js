/* Русско-японская война 1904–1905 — скрипты сайта.
   Используются: DOM, Web Storage (localStorage), Geolocation API,
   Media API (video/audio), библиотека Leaflet (карта). */
(function () {
    'use strict';

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

    /* ---------- Обёртка над localStorage (не падает, если хранилище недоступно) ---------- */
    const store = {
        get(key, fallback) {
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch (e) {
                return fallback;
            }
        },
        set(key, value) {
            try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
        },
        remove(key) {
            try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
        }
    };

    /* ---------- Мобильное меню ---------- */
    function initNav() {
        const btn = $('.nav-toggle');
        const nav = $('#main-nav');
        if (!btn || !nav) return;

        const setOpen = (open) => {
            nav.classList.toggle('open', open);
            btn.setAttribute('aria-expanded', String(open));
            btn.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
        };

        btn.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
        nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    }

    /* ---------- Фильтр карточек сражений (DOM) ---------- */
    function initBattleFilter() {
        const input = $('#battle-filter');
        const cards = $$('#battles .card');
        const empty = $('#battle-empty');
        if (!input || !cards.length) return;

        input.addEventListener('input', () => {
            const q = input.value.trim().toLowerCase();
            let shown = 0;
            cards.forEach((card) => {
                const match = card.textContent.toLowerCase().includes(q);
                card.hidden = !match;
                if (match) shown++;
            });
            if (empty) empty.hidden = shown !== 0;
        });
    }

    /* ---------- Управление видео и аудио (Media API) ---------- */
    function initMedia() {
        const video = $('#native-video');
        const audio = $('.media-audio audio');
        const box = $('.media-controls');

        // Видео и аудио не играют одновременно
        if (video && audio) {
            video.addEventListener('play', () => audio.pause());
            audio.addEventListener('play', () => video.pause());
        }
        if (!video || !box) return;

        const toggle = $('[data-action="toggle"]', box);
        const speedBtn = $('[data-action="speed"]', box);
        const timeEl = $('.media-time', box);
        const speeds = [1, 1.5, 2, 0.5];
        let speedIndex = 0;

        const fmt = (s) => {
            if (!isFinite(s)) return '0:00';
            const m = Math.floor(s / 60);
            const sec = Math.floor(s % 60);
            return m + ':' + String(sec).padStart(2, '0');
        };
        const refresh = () => { timeEl.textContent = fmt(video.currentTime) + ' / ' + fmt(video.duration); };

        box.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b) return;
            switch (b.dataset.action) {
                case 'toggle':
                    if (video.paused) {
                        const p = video.play();
                        if (p && p.catch) p.catch(() => {});
                    } else {
                        video.pause();
                    }
                    break;
                case 'seek': {
                    const t = video.currentTime + Number(b.dataset.step);
                    video.currentTime = Math.min(Math.max(0, t), video.duration || 0);
                    break;
                }
                case 'speed':
                    speedIndex = (speedIndex + 1) % speeds.length;
                    video.playbackRate = speeds[speedIndex];
                    speedBtn.textContent = 'Скорость ' + speeds[speedIndex] + '×';
                    break;
            }
        });

        video.addEventListener('play', () => { toggle.textContent = '⏸ Пауза'; });
        video.addEventListener('pause', () => { toggle.textContent = '▶ Пуск'; });
        video.addEventListener('ended', () => { toggle.textContent = '▶ Пуск'; });
        ['timeupdate', 'loadedmetadata', 'durationchange'].forEach((ev) => video.addEventListener(ev, refresh));
        refresh();
    }

    /* ---------- Карта (библиотека Leaflet) ---------- */
    const PORT_ARTHUR = [38.81, 121.26];

    const PLACES = [
        { name: 'Порт-Артур', coords: PORT_ARTHUR, date: '1904 — 1905',
          text: 'Главная русская база на Тихом океане. Осада крепости шла с августа 1904 года; гарнизон капитулировал 2 января 1905 года.' },
        { name: 'Ляоян', coords: [41.27, 123.17], date: 'август — сентябрь 1904',
          text: 'Крупное сражение в Маньчжурии. Русская армия отступила к Мукдену.' },
        { name: 'Мукден', coords: [41.80, 123.43], date: 'февраль — март 1905',
          text: 'Одно из крупнейших сухопутных сражений в истории до Первой мировой войны.' },
        { name: 'Цусимский пролив', coords: [34.6, 129.4], date: '27 — 28 мая 1905',
          text: 'Морское сражение: 2-я Тихоокеанская эскадра была разгромлена японским флотом под командованием Х. Того.' },
        { name: 'Владивосток', coords: [43.12, 131.89], date: '1905',
          text: 'Порт назначения 2-й Тихоокеанской эскадры и главная база флота на Дальнем Востоке.' }
    ];

    function popupNode(place) {
        const box = document.createElement('div');
        const h = document.createElement('h3');
        h.textContent = place.name;
        const d = document.createElement('small');
        d.textContent = place.date;
        const p = document.createElement('p');
        p.textContent = place.text;
        box.append(h, d, p);
        return box;
    }

    function initMap() {
        const el = $('#war-map');
        if (!el) return null;

        if (typeof L === 'undefined') {
            el.classList.add('map-fallback');
            el.textContent = 'Не удалось загрузить карту (библиотека Leaflet недоступна).';
            return null;
        }

        // preferCanvas: метки и линии рисуются средствами Canvas API
        const map = L.map(el, { scrollWheelZoom: false, preferCanvas: true });
        // убираем флаг из подписи Leaflet; ссылка на OpenStreetMap остаётся (требование лицензии)
        map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 12,
            attribution: '&copy; участники <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(map);

        const bounds = [];
        PLACES.forEach((place) => {
            bounds.push(place.coords);
            L.circleMarker(place.coords, {
                radius: 9, color: '#c9a961', weight: 2, fillColor: '#c9a961', fillOpacity: 0.55
            })
                .addTo(map)
                .bindTooltip(place.name)
                .bindPopup(popupNode(place));
        });
        map.fitBounds(bounds, { padding: [30, 30] });

        // колесо мыши включаем только после клика по карте, чтобы не мешать прокрутке страницы
        map.once('focus', () => map.scrollWheelZoom.enable());
        return map;
    }

    /* ---------- Геолокация: расстояние до Порт-Артура ---------- */
    function haversine(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const rad = (x) => x * Math.PI / 180;
        const dLat = rad(lat2 - lat1);
        const dLon = rad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 +
                  Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function initGeo(map) {
        const btn = $('#locate-btn');
        const out = $('#geo-result');
        if (!btn || !out) return;

        if (!('geolocation' in navigator)) {
            out.textContent = 'Ваш браузер не поддерживает геолокацию.';
            btn.disabled = true;
            return;
        }

        let overlay = null;
        btn.addEventListener('click', () => {
            out.textContent = 'Определяем местоположение…';
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    const { latitude, longitude } = pos.coords;
                    const km = haversine(latitude, longitude, PORT_ARTHUR[0], PORT_ARTHUR[1]);
                    out.textContent = 'От вас до Порт-Артура примерно ' +
                        Math.round(km).toLocaleString('ru-RU') + ' км по прямой.';

                    if (map && typeof L !== 'undefined') {
                        if (overlay) overlay.remove();
                        const me = L.circleMarker([latitude, longitude], {
                            radius: 7, color: '#e8d5b0', fillColor: '#e8d5b0', fillOpacity: 0.9
                        }).bindTooltip('Вы здесь');
                        const line = L.polyline([[latitude, longitude], PORT_ARTHUR], {
                            color: '#e8d5b0', weight: 2, dashArray: '6 6'
                        });
                        overlay = L.layerGroup([me, line]).addTo(map);
                        map.fitBounds([[latitude, longitude], PORT_ARTHUR], { padding: [40, 40] });
                    }
                },
                (err) => {
                    out.textContent = 'Не удалось определить местоположение: ' +
                        (err.code === 1 ? 'доступ запрещён.' : 'попробуйте позже.');
                },
                { timeout: 10000 }
            );
        });
    }

    /* ---------- Форма обратной связи (localStorage) ---------- */
    function initForm() {
        const form = $('.contact-form');
        if (!form) return;

        const nameI = $('#name');
        const emailI = $('#email');
        const topicI = $('#topic');
        const msgI = $('#message');
        const greet = $('#form-greeting');
        const status = $('#form-status');
        const counter = $('#msg-counter');
        const list = $('#sent-list');
        const historyBox = $('#history');
        const clearBtn = $('#clear-data');

        const KEY_PROFILE = 'rjw.profile';
        const KEY_DRAFT = 'rjw.draft';
        const KEY_HISTORY = 'rjw.history';

        const updateCounter = () => { counter.textContent = msgI.value.length + ' / ' + msgI.maxLength; };

        const renderHistory = () => {
            const items = store.get(KEY_HISTORY, []);
            list.replaceChildren();
            items.forEach((item) => {
                const li = document.createElement('li');
                const title = document.createElement('strong');
                title.textContent = item.topic + ' · ' + item.date;
                const text = document.createElement('p');
                text.textContent = item.message;
                li.append(title, text);
                list.append(li);
            });
            historyBox.hidden = items.length === 0;
        };

        // восстановление сохранённых данных
        const profile = store.get(KEY_PROFILE, null);
        if (profile) {
            nameI.value = profile.name || '';
            emailI.value = profile.email || '';
            greet.textContent = 'Добрый день, ' + (profile.name || 'гость') + '!';
            greet.hidden = false;
        }
        const draft = store.get(KEY_DRAFT, '');
        if (draft) msgI.value = draft;
        updateCounter();
        renderHistory();

        // автосохранение черновика
        msgI.addEventListener('input', () => {
            updateCounter();
            store.set(KEY_DRAFT, msgI.value);
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = nameI.value.trim();
            const entry = {
                topic: topicI.options[topicI.selectedIndex].text,
                message: msgI.value.trim(),
                date: new Date().toLocaleString('ru-RU')
            };

            store.set(KEY_PROFILE, { name, email: emailI.value.trim() });
            store.set(KEY_HISTORY, [entry, ...store.get(KEY_HISTORY, [])].slice(0, 5));
            store.remove(KEY_DRAFT);

            msgI.value = '';
            updateCounter();
            greet.textContent = 'Добрый день, ' + name + '!';
            greet.hidden = false;
            status.textContent = 'Спасибо, ' + name + '! Сообщение принято и добавлено в список ниже.';
            status.hidden = false;
            renderHistory();
        });

        clearBtn.addEventListener('click', () => {
            [KEY_PROFILE, KEY_DRAFT, KEY_HISTORY].forEach(store.remove);
            form.reset();
            updateCounter();
            greet.hidden = true;
            status.hidden = true;
            renderHistory();
        });
    }

    /* ---------- Запуск ---------- */
    initNav();
    initBattleFilter();
    initMedia();
    initGeo(initMap());
    initForm();
})();
