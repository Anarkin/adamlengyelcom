const copyStatus = document.getElementById("copy-status");

const masked = {
  p: "MjMgOTQgNDU5IDAzIDYzKw==",
};

function unmask(value) {
  return [...atob(value)].reverse().join("");
}

const FLASH_MS = 1250;
let statusTimer;

document.querySelectorAll(".copy-chip").forEach((button) => {
  let flashTimer;

  const flash = (className, message) => {
    button.classList.remove("copied", "failed");
    button.classList.add(className);
    copyStatus.textContent = message;

    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      button.classList.remove(className);
    }, FLASH_MS);

    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      copyStatus.textContent = "";
    }, FLASH_MS);
  };

  button.addEventListener("click", () => {
    const code = button.querySelector("code");

    const encoded = masked[button.dataset.reveal];
    let revealed = false;
    if (encoded) {
      revealed = true;
      const value = unmask(encoded);
      code.textContent = value;
      button.setAttribute("aria-label", `copy ${value} to clipboard`);
      button.title = "copy to clipboard";
      delete button.dataset.reveal;

      const label = button.closest("li").querySelector("[data-reveal-link]");
      if (label) {
        const link = document.createElement("a");
        link.href = `${label.dataset.revealLink}:${value.replaceAll(" ", "")}`;
        link.textContent = label.textContent;
        label.replaceWith(link);
      }
    }

    const failMessage = revealed
      ? "phone number revealed, copy failed"
      : "copy failed";

    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      flash("failed", failMessage);
      return;
    }

    navigator.clipboard.writeText(code.textContent).then(
      () => {
        flash("copied", `copied ${code.textContent} to clipboard`);
      },
      () => {
        flash("failed", failMessage);
      },
    );
  });
});
