const screens = [
  {
    id: "feed",
    title: "Feed",
    text: "Posts from the people you train with. The bar has five destinations: Feed, Explore, Moments, Messages and Profile.",
  },
  {
    id: "explore",
    title: "Explore",
    text: "One place for people, places, clubs and crews, activities and coaching. No feature needs its own bar button.",
  },
  {
    id: "explore-people",
    title: "People",
    text: "Members the server suggests, with a match score and the reason for it.",
  },
  {
    id: "explore-places",
    title: "Places",
    text: "Gyms and facilities. The map needs a map server, so the map card is empty in test mode.",
  },
  {
    id: "explore-clubs",
    title: "Clubs & crews",
    text: "Your clubs, crews and invitations, with the people who train together.",
  },
  {
    id: "explore-events",
    title: "Activities",
    text: "Sessions you can join, with capacity, open invites and attendance.",
  },
  {
    id: "explore-coaching",
    title: "Coaching",
    text: "Verified coaches, prices and booking.",
  },
  {
    id: "moments",
    title: "Moments",
    text: "Photo moments from sessions, captured from the middle of the bar.",
  },
  {
    id: "messages",
    title: "Messages",
    text: "Your inbox, message requests and group chats.",
  },
  {
    id: "profile",
    title: "Profile",
    text: "Your page and your stats. The account menu under it opens check-ins, the safety centre and settings. Alerts sit in the Feed header.",
  },
  { id: "checkins", title: "Check-ins", text: "Who is training where, right now." },
  {
    id: "account",
    title: "Account",
    text: "Sessions, purchases, your data and notifications, one tap from your profile.",
  },
];

const grid = document.getElementById("grid");

screens.forEach((screen, index) => {
  const card = document.createElement("button");
  card.className = "card";
  card.type = "button";
  card.innerHTML = `
    <div class="phone">
      <img src="shots/${screen.id}.png" alt="${screen.title} screen of the SWOLO app"
           width="720" height="1600" ${index > 2 ? 'loading="lazy"' : ""}>
    </div>
    <h3>${screen.title}</h3>
    <p>${screen.text}</p>
  `;
  card.addEventListener("click", () => open(index));
  grid.appendChild(card);
});

const viewer = document.getElementById("viewer");
const viewerImg = document.getElementById("viewer-img");
const viewerLabel = document.getElementById("viewer-label");
let current = 0;

function open(index) {
  current = (index + screens.length) % screens.length;
  const screen = screens[current];
  viewerImg.src = `shots/${screen.id}.png`;
  viewerImg.alt = `${screen.title} screen of the SWOLO app`;
  viewerLabel.textContent = `${screen.title} — ${screen.text}`;
  viewer.hidden = false;
  document.body.style.overflow = "hidden";
}

function close() {
  viewer.hidden = true;
  document.body.style.overflow = "";
}

document.getElementById("close").addEventListener("click", close);
document.getElementById("prev").addEventListener("click", () => open(current - 1));
document.getElementById("next").addEventListener("click", () => open(current + 1));
viewer.addEventListener("click", (event) => {
  if (event.target === viewer) close();
});

document.addEventListener("keydown", (event) => {
  if (viewer.hidden) return;
  if (event.key === "Escape") close();
  if (event.key === "ArrowLeft") open(current - 1);
  if (event.key === "ArrowRight") open(current + 1);
});
