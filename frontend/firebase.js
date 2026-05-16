// Firebase Configuration and Database Functions
// Structure: classrooms/[CLASSROOM]/[DATE]/[TIME]/studentDetails/[STUDENT_ID]/

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.REACT_APP_FIREBASE_DATABASE_URL,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
  measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID
};

// Make these global so they can be accessed
window.fbDatabase = null;
window.fbReady = false;
window.currentSessionPath = null;

// Initialize Firebase when SDK is available
function initializeFirebase() {
  console.log("🔥 Attempting Firebase initialization...");
  console.log("Firebase type:", typeof firebase);
  
  if (typeof firebase === 'undefined') {
    console.warn("⏳ Firebase SDK not yet available, retrying in 100ms...");
    setTimeout(initializeFirebase, 100);
    return;
  }
  
  try {
    // Initialize Firebase
    if (!firebase.apps || firebase.apps.length === 0) {
      firebase.initializeApp(firebaseConfig);
      console.log("✅ Firebase initializeApp called");
    } else {
      console.log("✅ Firebase already initialized");
    }
    
    // Get database reference
    window.fbDatabase = firebase.database();
    window.fbReady = true;
    
    console.log("🔥 Firebase READY for database operations!");
    console.log("📍 Database URL:", firebaseConfig.databaseURL);
    console.log("📊 Database instance created:", typeof window.fbDatabase);
    
  } catch (error) {
    console.error("❌ Firebase initialization error:", error.message);
    setTimeout(initializeFirebase, 500);
  }
}

// Start initialization immediately
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    console.log("📄 DOM loaded, initializing Firebase...");
    setTimeout(initializeFirebase, 100);
  });
} else {
  console.log("📄 Document already loaded, initializing Firebase...");
  setTimeout(initializeFirebase, 100);
}

// ============================================
// IST TIME HELPER FUNCTIONS
// ============================================

/**
 * Get current time in IST (Indian Standard Time - UTC+5:30)
 */
function getISTTime() {
  const utcTime = new Date();
  const istTime = new Date(utcTime.getTime() + (5.5 * 60 * 60 * 1000));
  return istTime;
}

/**
 * Get IST timestamp in ISO format
 */
function getISTTimestamp() {
  const istTime = getISTTime();
  return istTime.toISOString().replace('Z', '+05:30');
}

/**
 * Get IST date string (YYYY-MM-DD)
 */
function getISTDateString() {
  const istTime = getISTTime();
  const year = istTime.getUTCFullYear();
  const month = String(istTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get IST time string (HH-MM-SS)
 */
function getISTTimeString() {
  const istTime = getISTTime();
  const hours = String(istTime.getUTCHours()).padStart(2, '0');
  const minutes = String(istTime.getUTCMinutes()).padStart(2, '0');
  const seconds = String(istTime.getUTCSeconds()).padStart(2, '0');
  return `${hours}-${minutes}-${seconds}`;
}

// ============================================
// FIREBASE REALTIME DATABASE FUNCTIONS - NEW STRUCTURE
// ============================================

/**
 * Create a new session with new folder structure
 * Structure: classrooms/[CLASSROOM]/[DATE]/[TIME_STARTED]/
 */
async function createSession(classroomName = "Default Classroom") {
  try {
    console.log("🔥 createSession called for classroom:", classroomName);
    
    // Wait for Firebase to be ready
    let attempts = 0;
    while (!window.fbReady && attempts < 50) {
      await new Promise(r => setTimeout(r, 100));
      attempts++;
    }

    if (!window.fbReady || !window.fbDatabase) {
      console.error("❌ Firebase not ready");
      return null;
    }

    // Generate date and time strings in IST
    const dateStr = getISTDateString(); // YYYY-MM-DD (IST)
    const timeStr = getISTTimeString(); // HH-MM-SS format (IST)
    
    // Build path: classrooms/[CLASSROOM]/[DATE]/[TIME_STARTED]/
    const sessionPath = `classrooms/${classroomName}/${dateStr}/${timeStr}`;
    
    console.log("📁 Session path:", sessionPath);
    
    // Create session metadata with IST timestamps
    const sessionData = {
      totalStudents: 0,
      date: dateStr,
      timeStart: getISTTimestamp(),
      timeEnd: null,
      studentDetails: {}
    };

    // Save to Firebase
    await window.fbDatabase.ref(sessionPath).set(sessionData);
    
    window.currentSessionPath = sessionPath;
    console.log("✅ Session created at:", sessionPath);
    
    return sessionPath;
  } catch (error) {
    console.error("❌ Error creating session:", error);
    return null;
  }
}

/**
 * Save student detection data to Firebase (only when face is detected)
 * Structure: classrooms/[CLASSROOM]/[DATE]/[TIME]/studentDetails/[STUDENT_ID]/
 */
async function saveStudentDetection(sessionPath, studentId, detectionData) {
  try {
    if (!window.fbReady || !window.fbDatabase || !sessionPath) {
      console.warn("⚠️ Firebase not ready or no session path");
      return false;
    }

    // Build path to student data
    const studentPath = `${sessionPath}/studentDetails/${studentId}`;
    
    const data = {
      attentive: detectionData.attention === "Attentive" ? "Yes" : "No",
      emotion: detectionData.emotion,
      health: detectionData.health,
      time: getISTTimestamp()
    };

    await window.fbDatabase.ref(studentPath).set(data);
    console.log(`✅ Student ${studentId} data saved`);
    return true;
  } catch (error) {
    console.error("❌ Error saving detection data:", error);
    return false;
  }
}

/**
 * Update session total students count
 */
async function updateSessionTotalStudents(sessionPath, totalStudents) {
  try {
    if (!window.fbReady || !window.fbDatabase || !sessionPath) {
      return false;
    }

    const sessionRef = window.fbDatabase.ref(sessionPath);
    await sessionRef.update({
      totalStudents: totalStudents,
      lastUpdated: getISTTimestamp()
    });
    return true;
  } catch (error) {
    console.error("❌ Error updating total students:", error);
    return false;
  }
}

/**
 * End session - update timeEnd
 */
async function endSession(sessionPath) {
  try {
    if (!window.fbReady || !window.fbDatabase || !sessionPath) {
      return false;
    }

    const sessionRef = window.fbDatabase.ref(sessionPath);
    await sessionRef.update({
      timeEnd: getISTTimestamp()
    });
    console.log("✅ Session ended at:", sessionPath);
    window.currentSessionPath = null;
    return true;
  } catch (error) {
    console.error("❌ Error ending session:", error);
    return false;
  }
}

/**
 * Get all classrooms
 */
function getAllClassrooms(callback) {
  try {
    if (!window.fbReady || !window.fbDatabase) {
      console.warn("Firebase not ready");
      return;
    }

    const classroomsRef = window.fbDatabase.ref("classrooms");
    classroomsRef.on('value', (snapshot) => {
      const data = snapshot.val();
      callback(data || {});
    });
  } catch (error) {
    console.error("❌ Error fetching classrooms:", error);
  }
}

/**
 * Get session data
 */
function getSessionData(sessionPath, callback) {
  try {
    if (!window.fbReady || !window.fbDatabase) {
      return;
    }

    const sessionRef = window.fbDatabase.ref(sessionPath);
    sessionRef.on('value', (snapshot) => {
      const data = snapshot.val();
      callback(data || {});
    });
  } catch (error) {
    console.error("❌ Error fetching session data:", error);
  }
}

/**
 * Get all student data for a session
 */
function getSessionStudents(sessionPath, callback) {
  try {
    if (!window.fbReady || !window.fbDatabase) {
      return;
    }

    const studentsRef = window.fbDatabase.ref(`${sessionPath}/studentDetails`);
    studentsRef.on('value', (snapshot) => {
      const data = snapshot.val();
      callback(data || {});
    });
  } catch (error) {
    console.error("❌ Error fetching session students:", error);
  }
}

// Log Firebase readiness state periodically
setInterval(() => {
  if (window.fbReady) {
    console.log("🔥 Firebase is operational");
  }
}, 15000);
