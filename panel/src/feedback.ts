/** Small ways the page answers a click: short messages, and "click again to confirm". */

const TOAST_MS = 4000;
const PROBLEM_TOAST_MS = 12_000;
const ARMED_MS = 4000;

/** Show a short message in the corner. Click it to hide it early. */
export function toast(text: string, kind: "ok" | "problem" = "ok"): void {
  const box = document.createElement("button");
  box.type = "button";
  box.className = kind;
  box.textContent = text;
  box.title = "Hide";
  box.addEventListener("click", () => box.remove());
  setTimeout(() => box.remove(), kind === "ok" ? TOAST_MS : PROBLEM_TOAST_MS);
  document.getElementById("toasts")!.append(box);
}

/**
 * A button that needs a second click, for actions that interrupt people. The
 * question appears on the button itself, so there's no dialog to go and find.
 */
export function confirmOnButton(button: HTMLButtonElement, question: string, act: () => void) {
  const label = button.textContent;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const disarm = () => {
    clearTimeout(timer);
    timer = undefined;
    button.textContent = label;
    button.classList.remove("armed");
  };
  button.addEventListener("click", () => {
    if (timer !== undefined) {
      disarm();
      act();
      return;
    }
    button.textContent = question;
    button.classList.add("armed");
    timer = setTimeout(disarm, ARMED_MS);
  });
}
