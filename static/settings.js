async function loadBlacklist() {
    try {
        const res = await fetch("/api/blacklist");
        const data = await res.json();
        console.log("当前黑名单:", data);
        renderBlacklist(data.blacklist || []);
    } catch (e) {
        console.error("加载黑名单失败", e);
    }
}

function renderBlacklist(items) {
    const list = document.getElementById("blacklist-list");
    list.innerHTML = "";

    if (!items.length) {
        const li = document.createElement("li");
        li.className = "blacklist-empty";
        li.textContent = "当前没有任何应用被忽略。";
        list.appendChild(li);
        return;
    }

    items.forEach((name, idx) => {
        const li = document.createElement("li");
        li.className = "blacklist-item";

        const span = document.createElement("span");
        span.textContent = name;

        const btn = document.createElement("button");
        btn.textContent = "移除";
        btn.className = "secondary-btn";
        btn.addEventListener("click", () => {
            const next = items.slice(0, idx).concat(items.slice(idx + 1));
            saveBlacklist(next);
        });

        li.appendChild(span);
        li.appendChild(btn);
        list.appendChild(li);
    });
}

async function saveBlacklist(items) {
    try {
        const res = await fetch("/api/blacklist", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ blacklist: items }),
        });
        const data = await res.json();
        console.log("更新后的黑名单:", data);
        renderBlacklist(data.blacklist || []);
    } catch (e) {
        console.error("保存黑名单失败", e);
    }
}

window.addEventListener("load", () => {
    const input = document.getElementById("blacklist-input");
    const addBtn = document.getElementById("blacklist-add");

    addBtn.addEventListener("click", () => {
        const value = (input.value || "").trim();
        if (!value) return;

        // 先从当前 DOM 里收集一次
        const current = Array.from(document.querySelectorAll("#blacklist-list .blacklist-item span")).map(
            (el) => el.textContent || "",
        );
        if (!current.includes(value)) {
            current.push(value);
        }
        input.value = "";
        saveBlacklist(current);
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            addBtn.click();
        }
    });

    loadBlacklist();
});

