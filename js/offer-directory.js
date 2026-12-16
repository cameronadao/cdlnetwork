(() => {
  const root = document.querySelector("[data-offer-directory]");
  if (!root) return;
  const input = root.querySelector("#directory-query");
  const status = root.querySelector("#directory-status");
  const normalize = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const cards = [...root.querySelectorAll("[data-directory-card]")];
  const groups = [...root.querySelectorAll("[data-directory-group]")];
  function filter() {
    const terms = normalize(input.value).trim().split(/\s+/).filter(Boolean);
    let count = 0;
    cards.forEach(card => {
      const match = terms.every(term => normalize(card.dataset.search).includes(term));
      card.hidden = !match;
      if (match) count++;
    });
    groups.forEach(group => { group.hidden = !group.querySelector("[data-directory-card]:not([hidden])"); });
    const fr = document.documentElement.lang === "fr";
    status.textContent = count ? (fr ? count + " pages affichées" : count + " pages shown") : (fr ? "Aucun résultat. Essayez un autre mot." : "No results. Try another keyword.");
  }
  input.addEventListener("input", filter);
  document.addEventListener("cdl:languagechange", filter);
  filter();
})();