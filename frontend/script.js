// Firebase functions are now available globally (loaded from firebase.js)

document.addEventListener("DOMContentLoaded", () => {
    console.log("🎬 Classroom Attention System Initialized");
    
    // Backend API Configuration
    const API_BASE_URL = "http://localhost:5000";
    
    // Firebase Session Management
    let currentSessionPath = null;
    let lastStudentData = {}; // Track last saved student data to avoid duplicates
    const CLASSROOM_NAME = "Classroom 1"; // Can be changed
    
    // DOM Elements
    const videoFeed = document.getElementById("videoFeed");
    const toggleBtn = document.getElementById("toggleBtn");
    const cameraPlaceholder = document.getElementById("cameraPlaceholder");
    const studentsList = document.getElementById("studentsList");
    const totalStudents = document.getElementById("totalStudents");
    const attentiveCount = document.getElementById("attentiveCount");
    const healthCount = document.getElementById("healthCount");
    const attentivePercent = document.getElementById("attentivePercent");
    const statusText = document.getElementById("statusText");
    const sessionTime = document.getElementById("sessionTime");
    const frameCount = document.getElementById("frameCount");
    const loading = document.getElementById("loading");
    const connectionStatus = document.getElementById("connectionStatus");
    const connectionText = document.getElementById("connectionText");
    const modal = document.getElementById("detailModal");
    const closeModal = document.getElementById("closeModal");
    const fullscreenBtn = document.getElementById("fullscreenBtn");
    
    let isCameraActive = false;
    let sessionStartTime = null;
    let sessionTimer = null;
    let dataUpdateTimer = null;
    let lastFrameCount = 0;
    
    // Add error listener to video feed
    videoFeed.addEventListener('error', (e) => {
        console.error("Video feed error:", e);
        if (isCameraActive) {
            showCameraError("Video stream error. Check Chrome camera permissions: Settings → Privacy → Camera");
        }
    });
    
    // Add load listener to video feed
    videoFeed.addEventListener('load', () => {
        console.log("Video feed loaded successfully");
        if (isCameraActive && videoFeed.complete && videoFeed.naturalHeight !== 0) {
            onCameraReady();
        }
    });
    
    videoFeed.addEventListener('abort', () => {
        console.warn("Video stream aborted");
    });
    
    // Initialize system
    function initializeSystem() {
        console.log("Connecting to camera...");
        isCameraActive = true; // Set flag immediately
        loading.classList.add("active");
        connectionStatus.style.opacity = "0.5";
        connectionText.textContent = "Connecting...";
        
        const errorMsg = document.getElementById("errorMessage");
        const errorText = document.getElementById("errorText");
        errorMsg.style.display = "none";
        
        // Check if backend is running first
        fetch(`${API_BASE_URL}/api/students`)
            .then(response => {
                if (!response.ok) throw new Error("Backend not responding");
                console.log("Backend connected");
                
                // Force reload the video stream
                videoFeed.src = `${API_BASE_URL}/video_feed?t=` + Date.now();
                
                // Set timeout for stream initialization
                let timeout = 0;
                const maxTimeout = 10000; // 10 seconds
                let streamLoaded = false;
                
                const checkInterval = setInterval(() => {
                    timeout += 500;
                    
                    if (videoFeed.complete && videoFeed.naturalHeight !== 0) {
                        streamLoaded = true;
                        clearInterval(checkInterval);
                        console.log("Camera stream loaded");
                        onCameraReady();
                    } else if (timeout >= maxTimeout) {
                        clearInterval(checkInterval);
                        if (!streamLoaded) {
                            console.error("Camera stream timeout");
                            if (isCameraActive) {
                                showCameraError("Camera not opening. Check: 1) Permissions in Chrome 2) Camera is connected 3) No other app using camera");
                            }
                        }
                    }
                }, 500);
            })
            .catch(error => {
                console.error("Backend error:", error);
                if (isCameraActive) {
                    showCameraError("Cannot connect to server. Make sure backend is running.");
                    isCameraActive = false;
                }
            });
    }
    
    // Show error message
    function showCameraError(message) {
        const errorMsg = document.getElementById("errorMessage");
        const errorText = document.getElementById("errorText");
        errorText.textContent = message;
        errorMsg.style.display = "block";
        loading.classList.remove("active");
        connectionStatus.style.opacity = "0.5";
        connectionText.textContent = "Error";
        isCameraActive = false;
        videoFeed.src = "";
        cameraPlaceholder.style.display = "flex";
        toggleBtn.innerHTML = '<i data-feather="camera"></i> Start Camera';
        toggleBtn.style.background = "linear-gradient(135deg, #4fa3f0 0%, #1e5db8 100%)";
        feather.replace();
    }
    
    // Camera ready
    function onCameraReady() {
        loading.classList.remove("active");
        cameraPlaceholder.style.display = "none"; // Hide placeholder
        isCameraActive = true;
        toggleBtn.innerHTML = '<i data-feather="camera-off"></i> Stop Camera';
        feather.replace();
        toggleBtn.style.background = "linear-gradient(135deg, #ff9500 0%, #ff7b00 100%)";
        connectionStatus.style.opacity = "1";
        connectionText.textContent = "Connected";
        statusText.textContent = "Live Feed Active";
        sessionStartTime = Date.now();
        
        // 🔥 Create Firebase session with new structure
        createSession(CLASSROOM_NAME).then((sessionPath) => {
            currentSessionPath = sessionPath;
            console.log("🔥 Firebase session created at:", sessionPath);
        }).catch(err => console.error("Error creating Firebase session:", err));
        
        startSessionTimer();
        startDataUpdates();
    }
    
    // Session timer
    function startSessionTimer() {
        sessionTimer = setInterval(() => {
            if (sessionStartTime) {
                const elapsed = Math.floor((Date.now() - sessionStartTime) / 1000);
                const minutes = Math.floor(elapsed / 60);
                const seconds = elapsed % 60;
                sessionTime.textContent = 
                    `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
            }
        }, 1000);
    }
    
    // Stop session timer
    function stopSessionTimer() {
        if (sessionTimer) {
            clearInterval(sessionTimer);
            sessionTimer = null;
        }
    }
    
    // Fetch and update student data
    async function updateStudentData() {
        try {
            const response = await fetch(`${API_BASE_URL}/api/students`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            
            // The backend now sends a single object with student_count and students list
            updateStatistics(data); 
            displayStudents(data.students);
            
            // 🔥 Save to Firebase ONLY when new faces are detected (no looping)
            if (currentSessionPath && data.students) {
                // Save only new or changed student data
                for (const student of data.students) {
                    const studentKey = `${student.id}`;
                    const currentData = `${student.attention}-${student.emotion}-${student.health}`;
                    
                    // Check if data changed since last save
                    if (lastStudentData[studentKey] !== currentData) {
                        console.log(`📍 Saving Student ${student.id} data...`);
                        await saveStudentDetection(currentSessionPath, student.id, {
                            attention: student.attention,
                            emotion: student.emotion,
                            health: student.health
                        });
                        lastStudentData[studentKey] = currentData;
                    }
                }
                
                // Update total students count
                await updateSessionTotalStudents(currentSessionPath, data.student_count);
            }
            
        } catch (error) {
            console.error("Error fetching data:", error);
            // Maybe show an error on the UI that data fetching failed
            studentsList.innerHTML = '<div class="empty-state"><p>Error fetching student data.</p></div>';
        }
    }
    
    // Display students in list
    function displayStudents(students) {
        if (!students || students.length === 0) {
            studentsList.innerHTML = '<div class="empty-state"><p>Waiting for students...</p></div>';
            return;
        }
        
        let html = '';
        students.forEach((student, idx) => {
            const emotionClass = student.emotion === 'Happy' ? 'good' : 'neutral';
            const healthClass = student.health === 'Good' ? 'good' : 'bad';
            
            html += `
                <div class="student-item" onclick="showStudentDetails(${idx}, '${student.attention}', '${student.emotion}', '${student.health}')">
                    <div class="student-info">
                        <span class="student-name">Student ${student.id}</span>
                        <span class="student-status">${student.attention}</span>
                    </div>
                    <div class="student-details">
                        <span class="detail-badge ${emotionClass}">
                            <i data-feather="smile"></i> ${student.emotion}
                        </span>
                        <span class="detail-badge ${healthClass}">
                            <i data-feather="heart"></i> ${student.health}
                        </span>
                    </div>
                </div>
            `;
        });
        
        studentsList.innerHTML = html;
        feather.replace();
    }
    
    // Update statistics
    function updateStatistics(data) {
        const studentCount = data.student_count || 0;
        const students = data.students || [];
        
        const attentive = students.filter(s => s.attention === 'Attentive').length;
        const goodHealth = students.filter(s => s.health === 'Good').length;
        
        totalStudents.textContent = studentCount;
        attentiveCount.textContent = attentive;
        healthCount.textContent = goodHealth;
        
        if (studentCount > 0) {
            attentivePercent.textContent = Math.round((attentive / studentCount) * 100) + '%';
        } else {
            attentivePercent.textContent = '0%';
        }
    }
    
    // Start data updates
    function startDataUpdates() {
        dataUpdateTimer = setInterval(updateStudentData, 500);
        updateStudentData(); // Initial update
    }
    
    // Stop data updates
    function stopDataUpdates() {
        if (dataUpdateTimer) {
            clearInterval(dataUpdateTimer);
            dataUpdateTimer = null;
        }
        totalStudents.textContent = "0";
        attentiveCount.textContent = "0";
        healthCount.textContent = "0";
        attentivePercent.textContent = "0%";
        studentsList.innerHTML = '<div class="empty-state"><p>Waiting for students...</p></div>';
    }
    
    // Toggle Camera
    toggleBtn.addEventListener("click", () => {
        if (!isCameraActive) {
            console.log("Starting camera...");
            initializeSystem();
        } else {
            console.log("Stopping camera...");
            isCameraActive = false;
            videoFeed.src = ""; // Clear the video stream
            cameraPlaceholder.style.display = "flex"; // Show placeholder
            toggleBtn.innerHTML = '<i data-feather="camera"></i> Start Camera';
            feather.replace();
            toggleBtn.style.background = "linear-gradient(135deg, #4fa3f0 0%, #1e5db8 100%)";
            statusText.textContent = "Camera Stopped";
            connectionStatus.style.opacity = "0.5";
            connectionText.textContent = "Disconnected";
            stopSessionTimer();
            stopDataUpdates();
            sessionStartTime = null;
            sessionTime.textContent = "00:00";
            
            // 🔥 End Firebase session
            if (currentSessionPath) {
                endSession(currentSessionPath).then(() => {
                    console.log("🔥 Firebase session ended");
                }).catch(err => console.error("Error ending Firebase session:", err));
                currentSessionPath = null;
                lastStudentData = {}; // Reset student data tracker
            }
        }
    });
    
    
    // Video feed events
    videoFeed.addEventListener("load", () => {
        console.log("Image load event triggered");
        if (isCameraActive) {
            onCameraReady();
        }
    });
    
    videoFeed.addEventListener("error", () => {
        if (isCameraActive) {
            console.error("Video feed error");
            loading.classList.remove("active");
            loading.querySelector("p").textContent = "Camera Connection Failed";
            showCameraError("Failed to load video stream");
        }
    });
    
    // Modal functions
    closeModal.addEventListener("click", () => {
        modal.classList.remove("active");
    });
    
    modal.addEventListener("click", (e) => {
        if (e.target === modal) {
            modal.classList.remove("active");
        }
    });

    // Fullscreen toggle
    fullscreenBtn.addEventListener("click", () => {
        const videoWrapper = document.querySelector('.video-wrapper');
        if (!document.fullscreenElement) {
            videoWrapper.requestFullscreen();
            fullscreenBtn.innerHTML = '<i data-feather="minimize"></i>';
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
                fullscreenBtn.innerHTML = '<i data-feather="maximize"></i>';
            }
        }
        feather.replace();
    });
    
    // Show student details
    window.showStudentDetails = function(id, attention, emotion, health) {
        const modalTitle = document.getElementById("modalTitle");
        const modalBody = document.getElementById("modalBody");
        
        modalTitle.textContent = `Student ${id + 1} - Detailed Analysis`;
        
        const attentionColor = '#3fb950'; // Always attentive for now
        const emotionColor = emotion === 'Happy' ? '#3fb950' : '#d29922';
        const healthColor = health === 'Good' ? '#3fb950' : '#da3633';
        
        modalBody.innerHTML = `
            <div class="detail-item">
                <div class="detail-label">Attention Level</div>
                <div class="detail-value" style="color: ${attentionColor}">${attention}</div>
            </div>
            <div class="detail-item">
                <div class="detail-label">Emotion</div>
                <div class="detail-value" style="color: ${emotionColor}">${emotion}</div>
            </div>
            <div class="detail-item">
                <div class="detail-label">Health Status</div>
                <div class="detail-value" style="color: ${healthColor}">${health}</div>
            </div>
            <div class="detail-item">
                <div class="detail-label">Status</div>
                <div class="detail-value">
                    ${attention === 'Attentive' ? '<i data-feather="check-circle" style="color: #3fb950;"></i> Focused' : '<i data-feather="alert-triangle" style="color: #da3633;"></i> Needs Attention'}
                </div>
            </div>
        `;
        
        modal.classList.add("active");
        feather.replace();
    };
    console.log("System Features:");
    console.log("  - Real-time Face Detection");
    console.log("  - Attention Level Analysis");
    console.log("  - Health Status Monitoring");
    console.log("  - Expression Recognition");
    console.log("  - Session Recording");
    console.log("  - Multi-Student Detection");
});