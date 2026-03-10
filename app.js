import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, doc, setDoc, onSnapshot, collection } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyD2hhiCZllHsS01vdY0rJmA0TdJ9i5ABHg",
    authDomain: "ramazan-etkinlik.firebaseapp.com",
    projectId: "ramazan-etkinlik",
    storageBucket: "ramazan-etkinlik.firebasestorage.app",
    messagingSenderId: "569554682598",
    appId: "1:569554682598:web:66227f7d31dfe7a541f127"
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// DOM Elements
const txtQuestion = document.getElementById('current-question');
const btnSetQuestion = document.getElementById('btn-set-question');
const btnClearResponses = document.getElementById('btn-clear-responses');
const displayQuestion = document.getElementById('display-active-question');
const btnPushToGame = document.getElementById('btn-push-to-game');
const responsesList = document.getElementById('responses-list');
const boardResponsesList = document.getElementById('board-responses-list'); // Yeni eklenen alan
const toast = document.getElementById('toast');
const toastMsg = document.getElementById('toast-msg');

let currentActiveQuestion = "";
let rawResponses = []; // Will store { id, text }
let currentBoardAnswers = []; // Yeni
let usedResponseIds = new Set(); // Yeni
let latestResponsesSnapshot = null;

// Listen to active game state for tracking current board list
onSnapshot(doc(db, "active_game", "state"), (docSnap) => {
    if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.question === currentActiveQuestion) {
            currentBoardAnswers = data.answers || [];
        } else {
            currentBoardAnswers = [];
            usedResponseIds.clear();
        }
    } else {
        currentBoardAnswers = [];
        usedResponseIds.clear();
    }
    renderBoardList(); // Tahtayı her durumda güncelle
});

// Listen to the active question from Firebase so it survives page reloads
onSnapshot(doc(db, "active_game", "current_question"), (docSnap) => {
    if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.text && data.text !== currentActiveQuestion) {
            currentActiveQuestion = data.text;
            displayQuestion.innerText = data.text;
            txtQuestion.value = data.text;
            usedResponseIds.clear(); // Sorunun değişmesiyle sıfırla
            currentBoardAnswers = [];
            
            // Refilter responses if we already have them
            if (latestResponsesSnapshot) {
                processResponses(latestResponsesSnapshot);
            }
        }
    }
});

// --- 1. SET ACTIVE QUESTION ---
btnSetQuestion.addEventListener('click', async () => {
    const q = txtQuestion.value.trim();
    if (!q) { showToast("Lütfen bir soru girin!", true); return; }

    try {
        // We write to active_game/current_question so participant app knows what to display
        await setDoc(doc(db, "active_game", "current_question"), {
            text: q,
            timestamp: Date.now()
        });
        showToast("Soru başarıyla katılımcı ekranlarına gönderildi!");

        // Clear old responses for new question
        await setDoc(doc(db, "active_game", "state"), {
            question: q,
            answers: [] // blank board
        });
        
        usedResponseIds.clear();
        currentBoardAnswers = [];
        currentActiveQuestion = q;

    } catch (e) {
        showToast("Hata: " + e.message, true);
    }
});

// --- 2. LISTEN TO LIVE RESPONSES ---
// Users push to 'responses' collection
onSnapshot(collection(db, "responses"), (snapshot) => {
    latestResponsesSnapshot = snapshot;
    processResponses(snapshot);
});

function processResponses(snapshot) {
    rawResponses = [];
    snapshot.forEach(doc => {
        // Ensure we only count responses for the CURRENT question
        const data = doc.data();
        if (data.question === currentActiveQuestion && data.answer) {
            rawResponses.push({ id: doc.id, text: data.answer });
        }
    });

    renderList();
}

function renderList() {
    responsesList.innerHTML = '';
    
    // Yalnızca henüz gruplanmamış olanları göster
    const availableResponses = rawResponses.filter(r => !usedResponseIds.has(r.id));
    
    if (availableResponses.length === 0) {
        responsesList.innerHTML = '<li class="empty-state">Henüz bekleyen yanıt yok...</li>';
        return;
    }

    // Aynı cevapların alt alta gelmesi için alfabetik sıralama
    availableResponses.sort((a, b) => a.text.localeCompare(b.text)).forEach((item) => {
        const li = document.createElement('li');
        li.className = 'response-item';

        li.innerHTML = `
            <span class="resp-text">${item.text}</span>
            <input type="checkbox" class="resp-check" data-id="${item.id}">
        `;

        // visually highlight row when checked
        const cb = li.querySelector('.resp-check');
        cb.addEventListener('change', () => {
            if (cb.checked) li.classList.add('selected');
            else li.classList.remove('selected');
        });

        responsesList.appendChild(li);
    });
}

function renderBoardList() {
    if (!boardResponsesList) return;
    boardResponsesList.innerHTML = '';
    
    if (currentBoardAnswers.length === 0) {
        boardResponsesList.innerHTML = '<li class="empty-state" style="padding: 1rem;">Tahtada henüz yanıt yok...</li>';
        return;
    }
    
    currentBoardAnswers.forEach(answer => {
        const li = document.createElement('li');
        li.className = 'response-item';
        // Biraz daha kompakt ve farklı görünmesi için inline stil
        li.style.gridTemplateColumns = '3fr 1fr';
        li.style.cursor = 'default';
        
        li.innerHTML = `
            <span class="resp-text">${answer.text}</span>
            <span class="resp-count" style="text-align: right;">${answer.points} Puan</span>
        `;
        
        boardResponsesList.appendChild(li);
    });
}

// --- 3. PUSH TO GAME BOARD ---
const finalAnswerInput = document.getElementById('final-answer-input');

btnPushToGame.addEventListener('click', async () => {
    if (!currentActiveQuestion) {
        showToast("Önce bir aktif soru belirlemelisiniz!", true); return;
    }

    const checkedBoxes = document.querySelectorAll('.resp-check:checked');
    if (checkedBoxes.length === 0) {
        showToast("Tahtaya eklemek için en az 1 cevap seçmelisiniz!", true); return;
    }

    const groupText = finalAnswerInput.value.trim();
    if (!groupText) {
        showToast("Lütfen grubu temsil edecek ortak bir isim yazın (örn: ELMA)!", true);
        finalAnswerInput.focus();
        return;
    }

    if (currentBoardAnswers.length >= 6) {
        showToast("Oyun tahtasında en fazla 6 farklı cevap grubu olabilir!", true); return;
    }

    const points = checkedBoxes.length; // Kaç kişi işaretlendiyse puan o kadar

    const newAnswers = [...currentBoardAnswers, {
        text: groupText.toUpperCase(),
        points: points
    }];

    try {
        await setDoc(doc(db, "active_game", "state"), {
            question: currentActiveQuestion,
            answers: newAnswers
        });
        showToast(`Başarılı! "${groupText.toUpperCase()}" (${points} Puan) tahtaya eklendi.`);

        // Seçilenleri ekrandan kaldır
        checkedBoxes.forEach(cb => { 
            usedResponseIds.add(cb.dataset.id);
        });
        
        finalAnswerInput.value = '';
        renderList();
    } catch (e) {
        showToast("Hata: " + e.message, true);
    }
});

btnClearResponses.addEventListener('click', async () => {
    try {
        await setDoc(doc(db, "active_game", "state"), {
            question: currentActiveQuestion,
            answers: []
        });
        usedResponseIds.clear(); 
        if (latestResponsesSnapshot) {
            processResponses(latestResponsesSnapshot);
        } else {
            renderList();
        }
        showToast("Oyun tahtası temizlendi. Tüm cevaplar tekrar kullanılabilir.");
    } catch (e) { /* ignore */ }
});

function showToast(msg, isError = false) {
    toastMsg.innerText = msg;
    toast.style.borderColor = isError ? "var(--danger)" : "var(--success)";
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.classList.add('hidden'), 300);
    }, 3000);
}
