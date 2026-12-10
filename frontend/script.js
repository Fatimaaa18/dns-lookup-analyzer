// Frontend entry script for DNS Lookup and Analysis Tool (starter template)

document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("lookup-form");
    const statusMessage = document.getElementById("status-message");

    // Check backend health when the page loads
    fetch("/api/health")
        .then((response) => {
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return response.json();
        })
        .then((data) => {
            statusMessage.textContent = `Backend status: ${data.status}`;
        })
        .catch(() => {
            statusMessage.textContent = "Backend API is not reachable. Start the Flask server to test endpoints.";
        });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        statusMessage.textContent = "DNS lookup endpoint integration is not implemented yet.";
    });
});
