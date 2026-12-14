const API_URL = "http://127.0.0.1:8000";

let latestInput = null;
let latestExplanations = null;

const PRESETS = {
  high: {
    child_age_months: 18,
    child_sex: "Female",
    birth_weight_kg: 2.2,
    birth_size: "Small",
    had_diarrhea_2wk: "Yes",
    currently_breastfeeding: "Yes",
    mother_age_years: 22,
    mother_education: "Basic",
    wealth_quintile: "Poorest",
    province: "Karnali",
    residence: "Rural",
    improved_water: "No",
    improved_toilet: "No",
  },
  low: {
    child_age_months: 24,
    child_sex: "Male",
    birth_weight_kg: 3.3,
    birth_size: "Average",
    had_diarrhea_2wk: "No",
    currently_breastfeeding: "No",
    mother_age_years: 28,
    mother_education: "Higher",
    wealth_quintile: "Richest",
    province: "Bagmati",
    residence: "Urban",
    improved_water: "Yes",
    improved_toilet: "Yes",
  },
};

function fillPreset(type) {
  const preset = PRESETS[type];
  if (!preset) return;
  for (const [key, val] of Object.entries(preset)) {
    const el = document.getElementById(key);
    if (el) el.value = val;
  }
}

function readFormInput() {
  const bwRaw = document.getElementById("birth_weight_kg").value.trim();
  return {
    child_age_months: parseInt(document.getElementById("child_age_months").value, 10),
    child_sex: document.getElementById("child_sex").value,
    birth_weight_kg: bwRaw === "" ? null : parseFloat(bwRaw),
    birth_size: document.getElementById("birth_size").value,
    had_diarrhea_2wk: document.getElementById("had_diarrhea_2wk").value,
    currently_breastfeeding: document.getElementById("currently_breastfeeding").value,
    mother_age_years: parseInt(document.getElementById("mother_age_years").value, 10),
    mother_education: document.getElementById("mother_education").value,
    wealth_quintile: document.getElementById("wealth_quintile").value,
    province: document.getElementById("province").value,
    residence: document.getElementById("residence").value,
    improved_water: document.getElementById("improved_water").value,
    improved_toilet: document.getElementById("improved_toilet").value,
  };
}

function showError(msg) {
  const box = document.getElementById("error-box");
  box.textContent = msg;
  box.classList.remove("hidden");
}

function clearError() {
  const box = document.getElementById("error-box");
  box.textContent = "";
  box.classList.add("hidden");
}

function setLoading(isLoading) {
  const loader = document.getElementById("loading-text");
  const btn = document.getElementById("predict-btn");
  loader.classList.toggle("hidden", !isLoading);
  btn.disabled = isLoading;
  btn.textContent = isLoading ? "Screening..." : "Check Malnutrition Risk";
}

function badgeClassFor(level) {
  if (level === "Low Risk") return "badge badge-low";
  if (level === "Moderate Risk") return "badge badge-moderate";
  return "badge badge-high";
}

function barColorFor(level) {
  if (level === "Low Risk") return "#10b981";
  if (level === "Moderate Risk") return "#f59e0b";
  return "#dc2626";
}

function renderPredictions(predictions) {
  for (const cond of ["stunting", "wasting", "underweight"]) {
    const item = predictions[cond];
    document.getElementById(`pct-${cond}`).textContent = `${item.risk_percent}%`;

    const badge = document.getElementById(`lvl-${cond}`);
    badge.className = badgeClassFor(item.risk_level);
    badge.textContent = item.risk_level;

    const bar = document.getElementById(`bar-${cond}`);
    bar.style.width = `${Math.min(100, item.risk_percent)}%`;
    bar.style.backgroundColor = barColorFor(item.risk_level);
  }
}

function renderSelectedExplanation() {
  if (!latestExplanations) return;
  const cond = document.getElementById("explain-condition").value;
  const factors = latestExplanations[cond] || [];
  const list = document.getElementById("shap-list");

  list.innerHTML = factors
    .map((f) => {
      const cls = f.direction === "Increases Risk" ? "dir-up" : "dir-down";
      return `<li><span>${f.predictor}</span><span class="${cls}">${f.direction} (${f.shap_value > 0 ? "+" : ""}${f.shap_value})</span></li>`;
    })
    .join("");
}

function syncWhatIfDefaults(input) {
  document.getElementById("sim_wealth").value = input.wealth_quintile;
  document.getElementById("sim_education").value = input.mother_education;
  document.getElementById("sim_toilet").value = input.improved_toilet;
  document.getElementById("sim_water").value = input.improved_water;
  document.getElementById("sim_diarrhea").value = input.had_diarrhea_2wk;
}

document.getElementById("screening-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();
  setLoading(true);

  const payload = readFormInput();
  try {
    const res = await fetch(`${API_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail ? JSON.stringify(data.detail) : "Prediction request failed.");
    }

    latestInput = payload;
    latestExplanations = data.explanations;
    renderPredictions(data.predictions);
    renderSelectedExplanation();
    syncWhatIfDefaults(payload);
    document.getElementById("whatif-table-wrap").classList.add("hidden");
  } catch (err) {
    showError(`Could not reach FastAPI backend (${err.message}). Make sure uvicorn is running on port 8000.`);
  } finally {
    setLoading(false);
  }
});

async function runWhatIf() {
  if (!latestInput) {
    showError("Please run a baseline risk screening first before running What-If analysis.");
    return;
  }
  clearError();

  const changes = {
    wealth_quintile: document.getElementById("sim_wealth").value,
    mother_education: document.getElementById("sim_education").value,
    improved_toilet: document.getElementById("sim_toilet").value,
    improved_water: document.getElementById("sim_water").value,
    had_diarrhea_2wk: document.getElementById("sim_diarrhea").value,
  };

  try {
    const res = await fetch(`${API_URL}/what-if`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseline: latestInput, changes }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "What-If request failed.");
    }

    const tbody = document.getElementById("whatif-tbody");
    tbody.innerHTML = ["stunting", "wasting", "underweight"]
      .map((cond) => {
        const c = data.comparison[cond];
        const sign = c.change_percent > 0 ? "+" : "";
        const cls = c.change_percent <= 0 ? "dir-down" : "dir-up";
        return `
          <tr>
            <td style="text-transform: capitalize; font-weight: bold;">${cond}</td>
            <td>${c.before_percent}% (${c.before_level})</td>
            <td>${c.after_percent}% (${c.after_level})</td>
            <td class="${cls}">${sign}${c.change_percent}%</td>
          </tr>
        `;
      })
      .join("");

    document.getElementById("whatif-table-wrap").classList.remove("hidden");
  } catch (err) {
    showError(`What-If error: ${err.message}`);
  }
}
