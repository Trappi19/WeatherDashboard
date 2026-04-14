import Chart from 'chart.js/auto';
import axios from 'axios';
import { OpenMeteoClient } from 'openmeteo';

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const ADDRESS_SUGGEST_URL = "https://api-adresse.data.gouv.fr/search/";
const MIN_SUGGEST_LENGTH = 2;

const cityNameEl = document.getElementById("cityName");
const metaInfoEl = document.getElementById("metaInfo");
const errorEl = document.getElementById("errorEl");
const tempNowEl = document.getElementById("tempNow");
const feelNowEl = document.getElementById("feelNow");
const humidityNowEl = document.getElementById("humidityNow");
const windNowEl = document.getElementById("windNow");
const weatherLabelEl = document.getElementById("weatherLabel");
const formEl = document.getElementById("searchForm");
const cityInputEl = document.getElementById("cityInput");
const citySuggestionsEl = document.getElementById("citySuggestions");

let tempChart = null;
let suggestTimer = null;
let suggestRequestId = 0;

const weatherCodeToText = {
	0: "Ciel degage",
	1: "Principalement degage",
	2: "Partiellement nuageux",
	3: "Couvert",
	45: "Brouillard",
	48: "Brouillard givrant",
	51: "Bruine legere",
	53: "Bruine moderee",
	55: "Bruine dense",
	61: "Pluie legere",
	63: "Pluie moderee",
	65: "Pluie forte",
	71: "Neige legere",
	73: "Neige moderee",
	75: "Neige forte",
	80: "Averses legeres",
	81: "Averses moderees",
	82: "Averses violentes",
	95: "Orage"
};

function showError(message) {
	errorEl.textContent = message;
	errorEl.hidden = false;
}

function clearError() {
	errorEl.textContent = "";
	errorEl.hidden = true;
}

function clearCitySuggestions() {
	citySuggestionsEl.innerHTML = "";
	citySuggestionsEl.hidden = true;
}

function renderCitySuggestions(features) {
	clearCitySuggestions();
	const seen = new Set();

	for (const feature of features) {
		const label = feature?.properties?.label;
		if (!label || seen.has(label)) {
			continue;
		}

		seen.add(label);
		const itemEl = document.createElement("button");
		itemEl.type = "button";
		itemEl.className = "suggestion-item";
		itemEl.textContent = label;
		itemEl.addEventListener("mousedown", (event) => {
			event.preventDefault();
			cityInputEl.value = label;
			clearCitySuggestions();
			loadWeather(label);
		});
		citySuggestionsEl.appendChild(itemEl);
	}

	citySuggestionsEl.hidden = citySuggestionsEl.children.length === 0;
}

async function fetchCitySuggestions(query) {
	const response = await axios.get(ADDRESS_SUGGEST_URL, {
		params: {
			q: query,
			autocomplete: 1,
			limit: 6
		}
	});

	return response.data.features || [];
}

async function getCoordinates(cityName) {
	const response = await axios.get(GEOCODING_URL, {
		params: {
			name: cityName,
			count: 1,
			language: "fr",
			format: "json"
		}
	});

	if (!response.data.results || response.data.results.length === 0) {
		throw new Error("Ville introuvable. Essaie avec un autre nom.");
	}

	return response.data.results[0];
}

async function getWeatherData(latitude, longitude) {
	const response = await axios.get(FORECAST_URL, {
		params: {
			latitude,
			longitude,
			timezone: "auto",
			current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code",
			hourly: "temperature_2m"
		}
	});

	return response.data;
}

function formatHour(isoTime) {
	return new Date(isoTime).toLocaleTimeString("fr-FR", {
		hour: "2-digit",
		minute: "2-digit"
	});
}

function displayCurrentWeather(weatherData, city) {
	const current = weatherData.current;
	cityNameEl.textContent = city.name;
	metaInfoEl.textContent = `${city.country}${city.admin1 ? `, ${city.admin1}` : ""}`;
	tempNowEl.textContent = `${Math.round(current.temperature_2m)}°C`;
	feelNowEl.textContent = `${Math.round(current.apparent_temperature)}°C`;
	humidityNowEl.textContent = `${Math.round(current.relative_humidity_2m)}%`;
	windNowEl.textContent = `${Math.round(current.wind_speed_10m)} km/h`;
	weatherLabelEl.textContent = weatherCodeToText[current.weather_code] || `Code meteo: ${current.weather_code}`;
}

function displayChart(weatherData) {
	const labels = weatherData.hourly.time.slice(0, 24).map(formatHour);
	const values = weatherData.hourly.temperature_2m.slice(0, 24).map((value) => Number(value.toFixed(1)));

	if (tempChart) {
		tempChart.destroy();
	}

	const ctx = document.getElementById("temperatureChart");
	tempChart = new Chart(ctx, {
		type: "line",
		data: {
			labels,
			datasets: [{
				label: "Temperature (°C)",
				data: values,
				fill: true,
				tension: 0.35,
				borderColor: "#ffb703",
				backgroundColor: "rgba(255, 183, 3, 0.2)",
				pointRadius: 2.5
			}]
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			plugins: {
				legend: {
					labels: {
						color: "#f7fbff"
					}
				}
			},
			scales: {
				x: {
					ticks: { color: "#c7dff3" },
					grid: { color: "rgba(255, 255, 255, 0.08)" }
				},
				y: {
					ticks: { color: "#c7dff3" },
					grid: { color: "rgba(255, 255, 255, 0.08)" }
				}
			}
		}
	});
}

async function loadWeather(cityName) {
	try {
		clearError();
		const city = await getCoordinates(cityName);
		const weatherData = await getWeatherData(city.latitude, city.longitude);
		displayCurrentWeather(weatherData, city);
		displayChart(weatherData);
	} catch (error) {
		showError(error.message || "Erreur lors du chargement de la meteo.");
	}
}

formEl.addEventListener("submit", (event) => {
	event.preventDefault();
	const query = cityInputEl.value.trim();
	if (!query) {
		showError("Saisis une ville avant de lancer la recherche.");
		return;
	}

	clearCitySuggestions();
	loadWeather(query);
});

cityInputEl.addEventListener("input", () => {
	const query = cityInputEl.value.trim();

	if (suggestTimer) {
		clearTimeout(suggestTimer);
	}

	if (query.length < MIN_SUGGEST_LENGTH) {
		clearCitySuggestions();
		return;
	}

	suggestTimer = setTimeout(async () => {
		const currentRequestId = ++suggestRequestId;

		try {
			const features = await fetchCitySuggestions(query);
			if (currentRequestId !== suggestRequestId) {
				return;
			}

			renderCitySuggestions(features);
		} catch (_error) {
			if (currentRequestId === suggestRequestId) {
				clearCitySuggestions();
			}
		}
	}, 250);
});

cityInputEl.addEventListener("focus", () => {
	if (cityInputEl.value.trim().length >= MIN_SUGGEST_LENGTH && citySuggestionsEl.children.length > 0) {
		citySuggestionsEl.hidden = false;
	}
});

document.addEventListener("click", (event) => {
	const target = event.target;
	if (!(target instanceof Element)) {
		return;
	}

	if (!target.closest(".search-input-wrap")) {
		citySuggestionsEl.hidden = true;
	}
});

loadWeather("Paris");