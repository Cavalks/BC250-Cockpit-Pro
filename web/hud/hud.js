(() => {
    const SMOOTHING = 0.08;
    const SMOOTHING_CRISP = 0.20;
    const RENDER_INTERVAL_MS = 50;

    const state = {
        isPortuguese: detectPortuguese(),
        cpuCores: 8,
        cpuThreads: 16,
        cpuMaxTempC: 80,
        memoryTotalGb: 16,
        gpuCuActive: 40,
        gpuShaders: 2560,
        cpuTargetFreqMhz: 3500,
        gpuMaxFreqMhz: 1850,
        vramHotspotChip: 0,
        kernelRelease: '',

        raw: {
            cpuDieTemp: 52.0,
            gpuDieTemp: 51.0,
            vramHotspotTemp: 56.0,
            vrmTemp: 61.0,
            cpuFreqMhz: 1146,
            gpuSclkMhz: 700,
            cpuUsagePct: 15.0,
            gpuBusyPct: 14.0,
            totalPowerW: 35.0,
            fanRpm: 1820,
            vin12v: 12.09,
            cpuVin: 12.08,
            cpuVout: 1.004,
            cpuIout: 3.5,
            cpuPout: 3.5,
            cpuVrmTemp: 49.0,
            gpuVin: 12.09,
            gpuVout: 0.697,
            gpuIout: 10.0,
            gpuPout: 7.0,
            gpuVrmTemp: 53.0
        },

        smooth: {},
        cpuFreqHistory: [1100, 1120, 1140, 1130, 1150, 1146, 1140, 1146, 1152, 1148, 1146, 1140, 1146, 1146, 1142, 1146],
        gpuFreqHistory: [680, 690, 700, 700, 695, 700, 710, 705, 700, 700, 705, 700, 700, 700, 695, 700]
    };

    function detectPortuguese() {
        const saved = localStorage.getItem('bc250_hud_lang');
        if (saved === 'pt') return true;
        if (saved === 'en') return false;
        const lang = (navigator.language || '').toLowerCase();
        return lang.startsWith('pt');
    }

    function smoothVal(key, target, factor) {
        if (typeof target !== 'number' || Number.isNaN(target)) return 0.0;
        const current = state.smooth[key];
        if (current === undefined) {
            state.smooth[key] = target;
            return target;
        }
        const diff = target - current;
        if (Math.abs(diff) < 0.0005) {
            state.smooth[key] = target;
        } else {
            state.smooth[key] = current + diff * factor;
        }
        return state.smooth[key];
    }

    function formatKernelBadge(kernelRelease) {
        if (!kernelRelease) return 'CACHYOS · LIVE';
        const rel = kernelRelease.toLowerCase();
        let ver = kernelRelease.split('-')[0];
        if (kernelRelease.includes('-rc')) {
            const m = kernelRelease.match(/-rc\d+/i);
            if (m) ver += m[0];
        }
        let flavor = 'KERNEL';
        if (rel.includes('cachyos')) {
            if (rel.includes('rc-bc250') || rel.includes('rc')) flavor = 'CACHYOS RC';
            else if (rel.includes('bore')) flavor = 'CACHYOS BORE';
            else if (rel.includes('lto')) flavor = 'CACHYOS LTO';
            else if (rel.includes('sched-ext') || rel.includes('scx')) flavor = 'CACHYOS SCX';
            else flavor = 'CACHYOS';
        } else if (rel.includes('zen')) {
            flavor = 'ZEN';
        } else if (rel.includes('arch')) {
            flavor = 'ARCH';
        }
        return `${flavor} · ${ver}`;
    }

    function drawGauge(canvas, value, strokeColor, isOverclock) {
        const dpr = window.devicePixelRatio || 1;
        const cssSize = canvas.clientWidth || 92;
        const targetPx = Math.round(cssSize * dpr);
        if (canvas.width !== targetPx || canvas.height !== targetPx) {
            canvas.width = targetPx;
            canvas.height = targetPx;
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cssSize, cssSize);

        const cx = cssSize / 2;
        const cy = cssSize / 2;
        const r = cssSize * 0.34;
        const lw = Math.max(3.5, cssSize * 0.048);

        // Background track
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = lw;
        ctx.stroke();

        // Value arc (20°C to 90°C)
        const frac = Math.min(1.0, Math.max(0.0, (value - 20) / 70));
        const start = -Math.PI / 2;
        const end = start + frac * Math.PI * 2;

        // Pass 1: Neon bloom
        ctx.shadowColor = strokeColor;
        ctx.shadowBlur = isOverclock ? 7 : 6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, end);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isOverclock ? lw + 0.5 : lw;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Pass 2: Crisp core arc
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, end);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.restore();
    }

    function drawSparkline(canvas, history, minVal, maxVal, strokeColor, fillColor) {
        if (!history || history.length < 2) return;
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.clientWidth || 200;
        const h = canvas.clientHeight || 20;
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        const step = w / (history.length - 1);
        const denom = Math.max(1, maxVal - minVal);
        const pointY = (val) => h - Math.min(h - 2, Math.max(2, ((val - minVal) / denom) * (h - 4) + 2));

        // Fill
        ctx.beginPath();
        ctx.moveTo(0, pointY(history[0]));
        for (let i = 1; i < history.length; i++) {
            const xi = i * step;
            const yi = pointY(history[i]);
            const prevXi = (i - 1) * step;
            const prevYi = pointY(history[i - 1]);
            ctx.bezierCurveTo((prevXi + xi) / 2, prevYi, (prevXi + xi) / 2, yi, xi, yi);
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fillStyle = fillColor;
        ctx.fill();

        // Stroke
        ctx.beginPath();
        ctx.moveTo(0, pointY(history[0]));
        for (let j = 1; j < history.length; j++) {
            const xj = j * step;
            const yj = pointY(history[j]);
            const prevXj = (j - 1) * step;
            const prevYj = pointY(history[j - 1]);
            ctx.bezierCurveTo((prevXj + xj) / 2, prevYj, (prevXj + xj) / 2, yj, xj, yj);
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.restore();
    }

    function applyLanguageTexts() {
        const pt = state.isPortuguese;
        document.getElementById('vrm-section-title').textContent = pt
            ? 'ALIMENTAÇÃO & TELEMETRIA VRM'
            : 'POWER DELIVERY & VRM TELEMETRY';
        document.getElementById('rail-12v-label').textContent = pt ? 'RAIL 12V: ' : '12V RAIL: ';

        for (const id of ['cpu-cur-label', 'gpu-cur-label']) {
            document.getElementById(id).textContent = pt ? 'Corrente' : 'Current';
        }
        for (const id of ['cpu-pwr-label', 'gpu-pwr-label']) {
            document.getElementById(id).textContent = pt ? 'Potência' : 'Power';
        }
        for (const id of ['cpu-vin-label', 'gpu-vin-label']) {
            document.getElementById(id).textContent = pt ? 'Entrada Vin' : 'Input Vin';
        }
        for (const id of ['cpu-mos-label', 'gpu-mos-label']) {
            document.getElementById(id).textContent = pt ? 'Temp MOSFET' : 'MOSFET Temp';
        }
        document.getElementById('footer-power-label').textContent = pt ? 'POTÊNCIA' : 'POWER';
    }

    function renderFrame() {
        // Pula a renderização se a página não estiver em primeiro plano
        if (document?.hidden) return;
        const r = state.raw;
        const cpuDie = smoothVal('cpuDie', r.cpuDieTemp, SMOOTHING_CRISP);
        const gpuDie = smoothVal('gpuDie', r.gpuDieTemp, SMOOTHING_CRISP);
        const vramHotspot = smoothVal('vramHotspot', r.vramHotspotTemp, SMOOTHING_CRISP);
        const vrmTemp = smoothVal('vrmTemp', r.vrmTemp, SMOOTHING_CRISP);

        const cpuFreq = smoothVal('cpuFreq', r.cpuFreqMhz, SMOOTHING);
        const gpuSclk = smoothVal('gpuSclk', r.gpuSclkMhz, SMOOTHING);
        const cpuLoad = smoothVal('cpuLoad', r.cpuUsagePct, SMOOTHING_CRISP);
        const gpuLoad = smoothVal('gpuLoad', r.gpuBusyPct, SMOOTHING_CRISP);

        const totalPower = smoothVal('totalPower', r.totalPowerW, SMOOTHING);
        const fanRpm = smoothVal('fanRpm', r.fanRpm, SMOOTHING_CRISP);
        const vin12v = smoothVal('vin12v', r.vin12v, SMOOTHING);

        const cpuVin = smoothVal('cpuVin', r.cpuVin, SMOOTHING);
        const cpuVout = smoothVal('cpuVout', r.cpuVout, SMOOTHING);
        const cpuIout = smoothVal('cpuIout', r.cpuIout, SMOOTHING);
        const cpuPout = smoothVal('cpuPout', r.cpuPout, SMOOTHING);
        const cpuVrmTemp = smoothVal('cpuVrmTemp', r.cpuVrmTemp, SMOOTHING_CRISP);

        const gpuVin = smoothVal('gpuVin', r.gpuVin, SMOOTHING);
        const gpuVout = smoothVal('gpuVout', r.gpuVout, SMOOTHING);
        const gpuIout = smoothVal('gpuIout', r.gpuIout, SMOOTHING);
        const gpuPout = smoothVal('gpuPout', r.gpuPout, SMOOTHING);
        const gpuVrmTemp = smoothVal('gpuVrmTemp', r.gpuVrmTemp, SMOOTHING_CRISP);

        const isCpuOc = cpuFreq >= 3500;
        const isGpuOc = gpuSclk >= 1500;
        const anyOc = isCpuOc || isGpuOc;
        const pt = state.isPortuguese;

        // Pill badge
        const pill = document.getElementById('status-pill');
        pill.classList.toggle('is-oc', anyOc);
        document.getElementById('status-text').textContent = anyOc
            ? 'OC ACTIVE'
            : `${state.gpuCuActive} CUs ONLINE`;

        // Gauges
        const cpuGaugeEl = document.getElementById('gauge-cpu');
        cpuGaugeEl.classList.toggle('is-oc', isCpuOc);
        document.getElementById('cpu-temp-val').textContent = cpuDie.toFixed(1);
        document.getElementById('cpu-center-sub').textContent = isCpuOc ? 'BOOST' : 'CPU DIE';
        document.getElementById('cpu-gauge-title').textContent = isCpuOc ? 'CPU OVERCLOCK' : 'CPU ZEN 2';
        document.getElementById('cpu-gauge-sub').textContent = isCpuOc
            ? `${Math.round(cpuFreq)} MHz BOOST`
            : `${state.cpuCores}c / ${state.cpuThreads}t · ${state.cpuMaxTempC}°C`;
        drawGauge(document.getElementById('canvas-cpu'), cpuDie, isCpuOc ? '#ff4500' : '#38bdf8', isCpuOc);

        const gpuGaugeEl = document.getElementById('gauge-gpu');
        gpuGaugeEl.classList.toggle('is-oc', isGpuOc);
        document.getElementById('gpu-temp-val').textContent = gpuDie.toFixed(1);
        document.getElementById('gpu-center-sub').textContent = isGpuOc ? 'BOOST' : 'GPU DIE';
        document.getElementById('gpu-gauge-title').textContent = isGpuOc ? 'GPU OVERCLOCK' : 'GPU RDNA2';
        document.getElementById('gpu-gauge-sub').textContent = isGpuOc
            ? `${Math.round(gpuSclk)} MHz BOOST`
            : `${state.gpuCuActive} CUs · ${state.gpuShaders} SH`;
        drawGauge(document.getElementById('canvas-gpu'), gpuDie, isGpuOc ? '#ff3300' : '#00f0a8', isGpuOc);

        document.getElementById('vram-temp-val').textContent = vramHotspot.toFixed(1);
        document.getElementById('vram-gauge-sub').textContent = `Chip #${state.vramHotspotChip} · ${state.memoryTotalGb}GB`;
        drawGauge(document.getElementById('canvas-vram'), vramHotspot, '#f59e0b', false);

        // Processing cards
        document.getElementById('cpu-proc-card').classList.toggle('is-oc', isCpuOc);
        document.getElementById('cpu-freq-label').textContent = isCpuOc
            ? 'CPU Zen 2 (Overclock)'
            : (pt ? 'Frequência CPU Zen 2' : 'CPU Zen 2 Frequency');
        document.getElementById('cpu-freq-val').textContent = Math.round(cpuFreq);
        document.getElementById('cpu-freq-max').textContent = `/ ${state.cpuTargetFreqMhz} MHz`;
        document.getElementById('cpu-load-badge').textContent = `${Math.round(cpuLoad)}${pt ? '% CARGA' : '% LOAD'}`;
        drawSparkline(
            document.getElementById('cpu-spark-canvas'),
            state.cpuFreqHistory,
            400,
            state.cpuTargetFreqMhz || 3500,
            isCpuOc ? '#ff4500' : '#38bdf8',
            isCpuOc ? 'rgba(255, 69, 0, 0.22)' : 'rgba(56, 189, 248, 0.16)'
        );

        document.getElementById('gpu-proc-card').classList.toggle('is-oc', isGpuOc);
        document.getElementById('gpu-freq-label').textContent = isGpuOc
            ? 'GPU Oberon (Overclock)'
            : (pt ? 'Frequência GPU Oberon' : 'GPU Oberon Frequency');
        document.getElementById('gpu-freq-val').textContent = Math.round(gpuSclk);
        document.getElementById('gpu-freq-max').textContent = `/ ${state.gpuMaxFreqMhz} MHz`;
        document.getElementById('gpu-load-badge').textContent = `${Math.round(gpuLoad)}${pt ? '% CARGA' : '% LOAD'}`;
        drawSparkline(
            document.getElementById('gpu-spark-canvas'),
            state.gpuFreqHistory,
            300,
            state.gpuMaxFreqMhz || 1850,
            isGpuOc ? '#ff3300' : '#00f0a8',
            isGpuOc ? 'rgba(255, 51, 0, 0.22)' : 'rgba(0, 240, 168, 0.16)'
        );

        // VRM
        document.getElementById('rail-12v-val').textContent = `${vin12v.toFixed(2)}V`;

        document.getElementById('cpu-vrm-temp-top').textContent = `${cpuVrmTemp.toFixed(1)}°C`;
        document.getElementById('cpu-vout').textContent = `${cpuVout.toFixed(3)} V`;
        document.getElementById('cpu-iout').textContent = `${cpuIout.toFixed(1)} A`;
        document.getElementById('cpu-pout').textContent = `${cpuPout.toFixed(1)} W`;
        document.getElementById('cpu-vin').textContent = `${cpuVin.toFixed(2)} V`;
        document.getElementById('cpu-mos-temp').textContent = `${cpuVrmTemp.toFixed(1)} °C`;

        document.getElementById('gpu-vrm-temp-top').textContent = `${gpuVrmTemp.toFixed(1)}°C`;
        document.getElementById('gpu-vout').textContent = `${gpuVout.toFixed(3)} V`;
        document.getElementById('gpu-iout').textContent = `${gpuIout.toFixed(1)} A`;
        document.getElementById('gpu-pout').textContent = `${gpuPout.toFixed(1)} W`;
        document.getElementById('gpu-vin').textContent = `${gpuVin.toFixed(2)} V`;
        document.getElementById('gpu-mos-temp').textContent = `${gpuVrmTemp.toFixed(1)} °C`;

        // Footer
        document.getElementById('footer-power-val').textContent = `${Math.round(totalPower)}W SMU`;
        document.getElementById('footer-vrm-val').textContent = `${vrmTemp.toFixed(1)}°C`;
        document.getElementById('footer-fan-val').textContent = `${Math.round(fanRpm)} RPM`;
    }

    async function fetchTelemetry() {
        // Pula a busca de informações se a página não estiver em primeiro plano
        if (document?.hidden) return;
        try {
            const res = await fetch('/api/telemetry', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            const r = state.raw;

            if (data.software) {
                if (typeof data.software.cpu_temp_c === 'number') r.cpuDieTemp = data.software.cpu_temp_c;
                if (typeof data.software.cpu_freq_mhz === 'number') {
                    r.cpuFreqMhz = data.software.cpu_freq_mhz;
                    state.cpuFreqHistory.push(data.software.cpu_freq_mhz);
                    if (state.cpuFreqHistory.length > 24) state.cpuFreqHistory.shift();
                }
                if (typeof data.software.cpu_usage_pct === 'number') r.cpuUsagePct = data.software.cpu_usage_pct;
                if (typeof data.software.gpu_temp_c === 'number') r.gpuDieTemp = data.software.gpu_temp_c;
                if (typeof data.software.gpu_sclk_mhz === 'number') {
                    r.gpuSclkMhz = data.software.gpu_sclk_mhz;
                    state.gpuFreqHistory.push(data.software.gpu_sclk_mhz);
                    if (state.gpuFreqHistory.length > 24) state.gpuFreqHistory.shift();
                }
                if (typeof data.software.gpu_busy_pct === 'number') r.gpuBusyPct = data.software.gpu_busy_pct;
            }

            if (data.hardware) {
                if (data.hardware.cpu) {
                    if (typeof data.hardware.cpu.vout === 'number') r.cpuVout = data.hardware.cpu.vout;
                    if (typeof data.hardware.cpu.iout === 'number') r.cpuIout = data.hardware.cpu.iout;
                    if (typeof data.hardware.cpu.pout === 'number') r.cpuPout = data.hardware.cpu.pout;
                    if (typeof data.hardware.cpu.vin === 'number') {
                        r.cpuVin = data.hardware.cpu.vin;
                        r.vin12v = data.hardware.cpu.vin;
                    }
                    if (typeof data.hardware.cpu.temp === 'number') r.cpuVrmTemp = data.hardware.cpu.temp;
                }
                if (data.hardware.gpu) {
                    if (typeof data.hardware.gpu.vout === 'number') r.gpuVout = data.hardware.gpu.vout;
                    if (typeof data.hardware.gpu.iout === 'number') r.gpuIout = data.hardware.gpu.iout;
                    if (typeof data.hardware.gpu.pout === 'number') r.gpuPout = data.hardware.gpu.pout;
                    if (typeof data.hardware.gpu.vin === 'number') r.gpuVin = data.hardware.gpu.vin;
                    if (typeof data.hardware.gpu.temp === 'number') r.gpuVrmTemp = data.hardware.gpu.temp;
                }
                r.vrmTemp = Math.max(r.cpuVrmTemp, r.gpuVrmTemp);

                if (data.software && typeof data.software.gpu_ppt_w === 'number' && data.software.gpu_ppt_w > 0) {
                    r.totalPowerW = data.software.gpu_ppt_w;
                } else if (typeof data.hardware.total_power === 'number' && data.hardware.total_power > 0) {
                    r.totalPowerW = data.hardware.total_power;
                }
            }

            if (data.cooling && typeof data.cooling.fan_rpm === 'number') {
                r.fanRpm = data.cooling.fan_rpm;
            }

            if (data.memory) {
                if (typeof data.memory.hotspot_c === 'number') r.vramHotspotTemp = data.memory.hotspot_c;
                if (typeof data.memory.hotspot_chip === 'number') state.vramHotspotChip = data.memory.hotspot_chip;
            }
        } catch (_) { }
    }

    async function fetchOverclock() {
        try {
            const res = await fetch('/api/overclock', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            if (data.cpu && typeof data.cpu.target_freq_mhz === 'number' && data.cpu.target_freq_mhz > 0) {
                state.cpuTargetFreqMhz = data.cpu.target_freq_mhz;
            }
            if (data.cpu && typeof data.cpu.max_temp_c === 'number' && data.cpu.max_temp_c > 0) {
                state.cpuMaxTempC = data.cpu.max_temp_c;
            }
            if (data.gpu && typeof data.gpu.max_freq_mhz === 'number' && data.gpu.max_freq_mhz > 0) {
                state.gpuMaxFreqMhz = data.gpu.max_freq_mhz;
            }
        } catch (_) { }
    }

    async function fetchTopology() {
        try {
            const res = await fetch('/api/topology', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            if (data.kernel_release) {
                state.kernelRelease = data.kernel_release;
                document.getElementById('kernel-badge').textContent = formatKernelBadge(data.kernel_release);
            }
            if (typeof data.cpu_physical_cores === 'number' && data.cpu_physical_cores > 0) {
                state.cpuCores = data.cpu_physical_cores;
            }
            if (typeof data.cpu_logical_cores === 'number' && data.cpu_logical_cores > 0) {
                state.cpuThreads = data.cpu_logical_cores;
            }
            if (typeof data.gpu_cu_active === 'number' && data.gpu_cu_active > 0) {
                state.gpuCuActive = data.gpu_cu_active;
                state.gpuShaders = data.gpu_cu_active * 64;
            }
            if (typeof data.cpu_max_mhz === 'number' && data.cpu_max_mhz > 0) {
                state.cpuTargetFreqMhz = data.cpu_max_mhz;
            }
            if (typeof data.cpu_max_temp_c === 'number' && data.cpu_max_temp_c > 0) {
                state.cpuMaxTempC = data.cpu_max_temp_c;
            }
            if (typeof data.gpu_max_freq_mhz === 'number' && data.gpu_max_freq_mhz > 0) {
                state.gpuMaxFreqMhz = data.gpu_max_freq_mhz;
            } else if (typeof data.gpu_max_mhz === 'number' && data.gpu_max_mhz > 0) {
                state.gpuMaxFreqMhz = data.gpu_max_mhz;
            }
            if (typeof data.memory_total_gb === 'number' && data.memory_total_gb > 0) {
                state.memoryTotalGb = data.memory_total_gb;
            }
        } catch (_) { }
    }

    document.getElementById('lang-toggle').addEventListener('click', () => {
        state.isPortuguese = !state.isPortuguese;
        localStorage.setItem('bc250_hud_lang', state.isPortuguese ? 'pt' : 'en');
        applyLanguageTexts();
        renderFrame();
    });

    applyLanguageTexts();
    renderFrame();
    fetchTopology();
    fetchOverclock();
    fetchTelemetry();

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            fetchTelemetry();
            renderFrame();
        }
    });

    setInterval(renderFrame, RENDER_INTERVAL_MS);
    setInterval(fetchTelemetry, 700);
})();
