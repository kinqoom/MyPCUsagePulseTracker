let chart;
let trendChart;
let hasEverDrawn = false;

function buildChart(ctx, data) {
    if (!data || !Array.isArray(data.items)) {
        console.warn("后端返回的 data.items 非数组，跳过绘图", data);
        return;
    }

    const labels = data.items.map((i) => i.name);
    const values = data.items.map((i) => i.seconds);

    const palette = [
        "#4fd1c5",
        "#63b3ed",
        "#f6ad55",
        "#f56565",
        "#9f7aea",
        "#48bb78",
        "#ed64a6",
        "#38b2ac",
    ];

    const backgroundColors = values.map((_, idx) => palette[idx % palette.length]);

    if (!chart) {
        chart = new Chart(ctx, {
            type: "doughnut",
            data: {
                labels,
                datasets: [
                    {
                        label: "今日使用时长",
                        data: values,
                        backgroundColor: backgroundColors,
                        borderWidth: 2,
                        borderColor: "#05060b",
                        hoverBorderColor: "#ffffff",
                        hoverBorderWidth: 2,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "62%",
                plugins: {
                    legend: {
                        display: false,
                    },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                const item = data.items[ctx.dataIndex];
                                return `${item.name}: ${item.minutes} min (${item.percent}%)`;
                            },
                        },
                    },
                },
            },
        });
    } else {
        chart.data.labels = labels;
        chart.data.datasets[0].data = values;
        chart.update();
    }

    if (!hasEverDrawn && values.length > 0) {
        console.log("首次绘制圆环图", data);
        hasEverDrawn = true;
    }
}

function renderList(data) {
    const listEl = document.getElementById("app-list");
    listEl.innerHTML = "";
    const current = data.current_app;

    if (!data.items.length) {
        const empty = document.createElement("div");
        empty.className = "hint";
        empty.textContent = "暂无数据，请保持这个仪表盘运行一会儿，我们会开始统计你当前前台应用的使用时长。";
        listEl.appendChild(empty);
        return;
    }

    data.items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "app-row";
        if (item.name === current) {
            row.classList.add("highlight");
        }

        const name = document.createElement("span");
        name.className = "app-name";
        name.textContent = item.name;

        const time = document.createElement("span");
        time.className = "app-time";
        time.textContent = `${item.minutes} min`;

        const pct = document.createElement("span");
        pct.className = "app-pct";
        pct.textContent = `${item.percent}%`;

        row.appendChild(name);
        row.appendChild(time);
        row.appendChild(pct);

        listEl.appendChild(row);
    });
}


function buildTrendChart(ctx, trendData) {
    if (!trendData || !Array.isArray(trendData.days)) {
        console.warn("后端返回的 trendData.days 非数组，跳过折线图绘制", trendData);
        return;
    }

    const labels = trendData.days.map((d) => d.date.slice(5)); // 只显示 MM-DD
    const values = trendData.days.map((d) => d.total_minutes);

    if (!trendChart) {
        trendChart = new Chart(ctx, {
            type: "line",
            data: {
                labels,
                datasets: [
                    {
                        label: "每天总使用时长 (min)",
                        data: values,
                        borderColor: "#60a5fa",
                        backgroundColor: "rgba(96,165,250,0.16)",
                        tension: 0.25,
                        fill: true,
                        pointRadius: 4,
                        pointBackgroundColor: "#bfdbfe",
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false,
                    },
                },
                scales: {
                    x: {
                        grid: {
                            color: "rgba(148,163,184,0.18)",
                        },
                        ticks: {
                            color: "#cbd5f5",
                            font: { size: 11 },
                        },
                    },
                    y: {
                        beginAtZero: true,
                        grid: {
                            color: "rgba(148,163,184,0.2)",
                        },
                        ticks: {
                            color: "#cbd5f5",
                            font: { size: 11 },
                        },
                    },
                },
            },
        });
    } else {
        trendChart.data.labels = labels;
        trendChart.data.datasets[0].data = values;
        trendChart.update();
    }
}


async function fetchDataAndRender() {
    try {
        const res = await fetch("/api/today");
        const data = await res.json();
        console.log("后端 /api/today 返回数据:", data);

        const totalMinutes = typeof data.total_minutes === "number" ? data.total_minutes : 0;
        document.getElementById("total-minutes").textContent = `${totalMinutes} min`;
        document.getElementById("current-app").textContent = data.current_app || "--";
        document.getElementById("today-date").textContent = data.today || "--";

        const canvas = document.getElementById("usage-donut");
        if (!canvas) {
            console.warn("找不到 canvas#usage-donut，无法绘制图表");
            return;
        }

        const ctx = canvas.getContext("2d");
        if (!ctx) {
            console.warn("无法获取 canvas 上下文，跳过绘图");
            return;
        }

        buildChart(ctx, data);
        renderList(data);

        // 再请求最近 7 天趋势数据
        const trendRes = await fetch("/api/last7");
        const trend = await trendRes.json();
        console.log("后端 /api/last7 返回数据:", trend);

        const trendCanvas = document.getElementById("trend-line");
        if (trendCanvas) {
            const tctx = trendCanvas.getContext("2d");
            if (tctx) {
                buildTrendChart(tctx, trend);
            }
        }
    } catch (e) {
        console.error("加载数据失败", e);
    }
}

window.addEventListener("load", () => {
    fetchDataAndRender();
    // 每 5 秒刷新一次数据
    setInterval(fetchDataAndRender, 5000);
});

