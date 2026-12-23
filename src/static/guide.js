// A guide with one picture per step. index.html holds the steps, and the list
// beside them is made from their titles.
export function pictureGuide(dialog, ...openers) {
  const $ = (name) => dialog.querySelector("." + name);
  const list = $("guideList"),
    back = $("guideBack"),
    next = $("guideNext");
  const steps = [...$("guideSteps").children];
  let step = 0;
  function show(index) {
    step = index;
    steps.forEach((figure, i) => (figure.hidden = i !== step));
    links.forEach((link, i) =>
      i === step
        ? link.setAttribute("aria-current", "step")
        : link.removeAttribute("aria-current"),
    );
    // Hiding the button would drop the keyboard focus.
    back.setAttribute("aria-disabled", String(step === 0));
    next.textContent = step === steps.length - 1 ? "Done" : "Next";
    $("guideCount").textContent = `Step ${step + 1} of ${steps.length}`;
    $("guideSteps").scrollTop = 0;
  }
  const links = steps.map((figure, i) => {
    const link = document.createElement("button");
    link.type = "button";
    link.textContent = figure.querySelector("h2").textContent;
    link.onclick = () => show(i);
    const row = document.createElement("li");
    row.append(link);
    list.append(row);
    return link;
  });
  back.onclick = () => {
    if (step) show(step - 1);
  };
  next.onclick = () => {
    if (step < steps.length - 1) return show(step + 1);
    dialog.close();
    show(0);
  };
  $("closeGuide").onclick = () => dialog.close();
  // Closing part way keeps the place, so the guide can be followed along.
  for (const opener of openers) opener.onclick = () => dialog.showModal();
  show(0);
}
