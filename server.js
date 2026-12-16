const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ADMIN_CREDS = {
    username: 'admin',
    password: '123'
};

function createInitialDb() {
    return {
        settings: {
            savingRate: 5.0,
            loanRate: 10.0
        },
        users: {
            "1001": {
                stk: "1001",
                name: "NGUYEN VAN A",
                age: 20,
                pin: "1234",
                balance: 5000000,
                saving: 0,
                loan: 0,
                history: []
            },
            "1002": {
                stk: "1002",
                name: "TRAN THI B",
                age: 22,
                pin: "1234",
                balance: 2000000,
                saving: 0,
                loan: 0,
                history: []
            }
        }
    };
}

let db = createInitialDb();

function isAdmin(req) {
    const { username, password } = req.body || {};
    return username === ADMIN_CREDS.username && password === ADMIN_CREDS.password;
}

function generateTxCode() {
    return 'BNK' + Math.floor(10000000 + Math.random() * 90000000);
}

// --- API CHO APP ---

app.post('/api/login', (req, res) => {
    const { stk, pin } = req.body || {};
    const user = db.users[stk];
    if (!user || user.pin !== String(pin)) {
        return res.status(401).json({ success: false, message: 'Sai STK hoac ma PIN!' });
    }
    res.json({ success: true, user, settings: db.settings });
});

app.get('/api/user/:stk', (req, res) => {
    const user = db.users[req.params.stk];
    if (!user) return res.status(404).json({ success: false, message: 'Khong tim thay STK' });
    res.json({ success: true, user, settings: db.settings });
});

app.get('/api/lookup/:stk', (req, res) => {
    const user = db.users[req.params.stk];
    if (!user) return res.status(404).json({ success: false, message: 'Khong tim thay STK' });
    res.json({ success: true, stk: user.stk, name: user.name, age: user.age });
});

app.post('/api/transfer', (req, res) => {
    const { fromStk, toStk, amount, message } = req.body || {};
    const numAmount = Number(amount);

    const sender = db.users[fromStk];
    const receiver = db.users[toStk];

    if (!sender || !receiver) {
        return res.status(400).json({ success: false, message: 'Tai khoan khong ton tai!' });
    }
    if (fromStk === toStk) {
        return res.status(400).json({ success: false, message: 'Khong the tu chuyen cho chinh minh!' });
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0 || sender.balance < numAmount) {
        return res.status(400).json({ success: false, message: 'So tien khong hop le hoac so du khong du!' });
    }

    const txCode = generateTxCode();
    const time = new Date().toLocaleString('vi-VN');

    sender.balance -= numAmount;
    receiver.balance += numAmount;

    sender.history.unshift({
        txCode,
        type: 'OUT',
        amount: numAmount,
        partner: receiver.name,
        partnerStk: toStk,
        message: message || 'Chuyen tien',
        time
    });

    receiver.history.unshift({
        txCode,
        type: 'IN',
        amount: numAmount,
        partner: sender.name,
        partnerStk: fromStk,
        message: message || 'Chuyen tien',
        time
    });

    res.json({ success: true, txCode, newBalance: sender.balance, time });
});

app.post('/api/saving', (req, res) => {
    const { stk, action, amount } = req.body || {};
    const numAmount = Number(amount);
    const user = db.users[stk];

    if (!user || !Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Du lieu khong hop le' });
    }

    if (action === 'deposit') {
        if (user.balance < numAmount) {
            return res.status(400).json({ success: false, message: 'So du khong du' });
        }
        user.balance -= numAmount;
        user.saving += numAmount;
    } else if (action === 'withdraw') {
        if (user.saving < numAmount) {
            return res.status(400).json({ success: false, message: 'Tien tiet kiem khong du' });
        }
        const interest = Math.floor(numAmount * (db.settings.savingRate / 100));
        user.saving -= numAmount;
        user.balance += (numAmount + interest);
    } else {
        return res.status(400).json({ success: false, message: 'Hanh dong khong hop le' });
    }

    res.json({ success: true, user });
});

app.post('/api/loan', (req, res) => {
    const { stk, action, amount } = req.body || {};
    const numAmount = Number(amount);
    const user = db.users[stk];

    if (!user || !Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Du lieu khong hop le' });
    }

    if (action === 'borrow') {
        const totalDebt = Math.ceil(numAmount * (1 + db.settings.loanRate / 100));
        user.balance += numAmount;
        user.loan += totalDebt;
    } else if (action === 'repay') {
        if (user.balance < numAmount) {
            return res.status(400).json({ success: false, message: 'So du khong du tra no' });
        }
        const actualPay = Math.min(numAmount, user.loan);
        user.balance -= actualPay;
        user.loan -= actualPay;
    } else {
        return res.status(400).json({ success: false, message: 'Hanh dong khong hop le' });
    }

    res.json({ success: true, user });
});

// --- API ADMIN ---

app.post('/api/admin/login', (req, res) => {
    if (!isAdmin(req)) {
        return res.status(401).json({ success: false, message: 'Sai ten tai khoan hoac mat khau!' });
    }
    res.json({ success: true });
});

app.post('/api/admin/data', (req, res) => {
    if (!isAdmin(req)) {
        return res.status(401).json({ success: false, message: 'Chua dang nhap Admin' });
    }
    res.json({ success: true, db });
});

app.post('/api/admin/update-user', (req, res) => {
    if (!isAdmin(req)) {
        return res.status(401).json({ success: false, message: 'Chua dang nhap Admin' });
    }

    const { stk, name, age, pin, balance, saving, loan } = req.body || {};
    const cleanStk = String(stk || '').trim();
    const cleanName = String(name || '').trim();

    if (!cleanStk || !cleanName) {
        return res.status(400).json({ success: false, message: 'Vui long nhap STK va ten!' });
    }

    if (!db.users[cleanStk]) {
        db.users[cleanStk] = {
            stk: cleanStk,
            name: cleanName.toUpperCase(),
            age: Number(age || 0),
            pin: String(pin || '1234').trim(),
            balance: Number(balance || 0),
            saving: Number(saving || 0),
            loan: Number(loan || 0),
            history: []
        };
    } else {
        db.users[cleanStk].name = cleanName.toUpperCase();
        if (age !== undefined && age !== '') db.users[cleanStk].age = Number(age);
        if (pin !== undefined && String(pin).trim() !== '') db.users[cleanStk].pin = String(pin).trim();
        if (balance !== undefined && balance !== '') db.users[cleanStk].balance = Number(balance);
        if (saving !== undefined && saving !== '') db.users[cleanStk].saving = Number(saving);
        if (loan !== undefined && loan !== '') db.users[cleanStk].loan = Number(loan);
    }

    res.json({ success: true, db });
});

app.post('/api/admin/update-rates', (req, res) => {
    if (!isAdmin(req)) {
        return res.status(401).json({ success: false, message: 'Chua dang nhap Admin' });
    }

    const { savingRate, loanRate } = req.body || {};
    db.settings.savingRate = Number(savingRate);
    db.settings.loanRate = Number(loanRate);
    res.json({ success: true, settings: db.settings });
});

app.post('/api/admin/reset', (req, res) => {
    if (!isAdmin(req)) {
        return res.status(401).json({ success: false, message: 'Chua dang nhap Admin' });
    }

    db = createInitialDb();
    res.json({ success: true, message: 'Da reset server thanh cong!', db });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Bank server running on port ${PORT}`);
});
