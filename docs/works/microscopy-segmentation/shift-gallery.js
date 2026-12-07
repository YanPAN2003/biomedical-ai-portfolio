const data = JSON.parse(document.getElementById("shift-data").textContent);
const choices = document.getElementById("shift-case");
choices.addEventListener("change", () => {
  const selected = data[choices.value];
  document.getElementById("shift-example").src = selected.file;
  document.getElementById("shift-caption").textContent = selected.description;
});
