// Welcome message
console.log("Welcome to Job Portal Management System");

// Apply Now button functionality
let buttons = document.querySelectorAll(".job-card button");

buttons.forEach(function(button) {
    button.addEventListener("click", function() {
        alert("Thank you for your interest! Job application feature will be available soon.");
    });
});

// Explore Jobs button
let exploreButton = document.querySelector(".btn");

exploreButton.addEventListener("click", function() {
    console.log("Exploring available jobs");
});