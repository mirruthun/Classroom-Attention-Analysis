from flask import Flask, render_template, Response, jsonify
import cv2
import numpy as np
import threading

app = Flask(__name__, 
            template_folder='../frontend', 
            static_folder='../frontend', 
            static_url_path='')

@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return response

# Load detection models
face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
smile_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_smile.xml")

students_lock = threading.Lock()
frame_data = {
    'frame_count': 0,
    'student_count': 0,
    'students': []
}

def analyze_student(frame, gray, face):
    x, y, w, h = face
    roi_gray = gray[y:y+h, x:x+w]
    roi_color = frame[y:y+h, x:x+w]
    
    # --- 1. ATTENTION ---
    attention = "Attentive"
    
    # --- 2. EMOTION (Happy / Neutral) ---
    # We focus on the mouth region
    mouth_area = roi_gray[int(h*0.6):h, :]
    # Reduced minNeighbors to 15 to make 'Happy' easier to trigger
    smiles = smile_cascade.detectMultiScale(mouth_area, 1.7, 15)
    
    if len(smiles) > 0:
        emotion = "Happy"
        emotion_color = (0, 255, 0)      # Green
    else:
        emotion = "Neutral"
        emotion_color = (255, 255, 255)  # White
        
    # --- 3. HEALTH (Good / Bad) ---
    # Adjusted Logic: Check the average brightness of the face
    hsv_roi = cv2.cvtColor(roi_color, cv2.COLOR_BGR2HSV)
    avg_brightness = np.mean(hsv_roi[:, :, 2])
    
    # WIDENED THRESHOLD: 
    # Previously 90-220. Now 40-250. 
    # Unless it is pitch black (40) or pure white (250), it stays "Good".
    if 40 < avg_brightness < 250:
        health = "Good"
        health_color = (0, 255, 0) # Green
    else:
        health = "Bad"
        health_color = (0, 0, 255) # Red
        
    return {
        'coords': (x, y, w, h),
        'attention': attention,
        'emotion': emotion,
        'emotion_color': emotion_color,
        'health': health,
        'health_color': health_color
    }

def generate_frames():
    global frame_data
    cap = cv2.VideoCapture(0)
    
    # Auto-adjust camera exposure if possible
    cap.set(cv2.CAP_PROP_BRIGHTNESS, 150) 

    while True:
        success, frame = cap.read()
        if not success:
            break
        
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        # Optimized face detection parameters
        faces = face_cascade.detectMultiScale(gray, 1.3, 5, minSize=(50, 50))
        
        current_students = []
        for idx, face in enumerate(faces):
            data = analyze_student(frame, gray, face)
            x, y, w, h = data['coords']
            
            current_students.append({
                'id': idx + 1,
                'attention': data['attention'],
                'emotion': data['emotion'],
                'health': data['health']
            })
            
            # --- Draw UI ---
            cv2.rectangle(frame, (x, y), (x+w, y+h), (0, 255, 0), 2)
            
            font = cv2.FONT_HERSHEY_SIMPLEX
            # Draw multi-line status
            cv2.putText(frame, f"S{idx+1}: {data['attention']}", (x, y-50), font, 0.6, (0, 255, 0), 2)
            cv2.putText(frame, f"Emotion: {data['emotion']}", (x, y-30), font, 0.6, data['emotion_color'], 2)
            cv2.putText(frame, f"Health: {data['health']}", (x, y-10), font, 0.6, data['health_color'], 2)

        with students_lock:
            frame_data['students'] = current_students
            frame_data['student_count'] = len(faces)
            frame_data['frame_count'] += 1

        ret, buffer = cv2.imencode('.jpg', frame)
        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + buffer.tobytes() + b'\r\n')

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/video_feed')
def video_feed():
    return Response(generate_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/api/students')
def get_students():
    with students_lock:
        return jsonify(frame_data)

if __name__ == "__main__":
    app.run(debug=True, port=5000, threaded=True)