// Moist vs Choco Game Logic

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Audio setup - create a clean hit sound using Web Audio API
const audioContext = new (window.AudioContext || window.webkitAudioContext)();
let lastSoundTime = 0;
const SOUND_DEBOUNCE_MS = 100; // Minimum 100ms between sounds for cleaner audio

// Load special shot sound effects
const moistSpecialSound = new Audio('audio/moist_bang.mp3');
const chocoSpecialSound = new Audio('audio/choco_bang.mp3');

// Set volume for special sounds (adjust as needed)
moistSpecialSound.volume = 0.7;
chocoSpecialSound.volume = 0.7;

function playHitSound() {
    try {
        // Debounce rapid sound calls
        const currentTime = Date.now();
        if (currentTime - lastSoundTime < SOUND_DEBOUNCE_MS) {
            return;
        }
        lastSoundTime = currentTime;

        // Create a crisp, consistent "pop" sound
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        // Use a square wave for a more distinctive "pop" sound
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(440, audioContext.currentTime); // A4 note
        
        // Very short, sharp volume envelope for consistent "pop"
        gainNode.gain.setValueAtTime(0, audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.1, audioContext.currentTime + 0.01); // Quick attack
        gainNode.gain.linearRampToValueAtTime(0, audioContext.currentTime + 0.08); // Quick decay
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.08);
        
    } catch (e) {
        // Silent fallback if audio context fails
        console.log("Audio not available");
    }
}

function playSpecialShotSound(character) {
    try {
        let sound = character.name === 'Moist Mogul' ? moistSpecialSound : chocoSpecialSound;
        
        // Reset and play the sound
        sound.currentTime = 0;
        sound.play().catch(e => console.log("Special shot audio not available"));
    } catch (e) {
        console.log("Special shot audio not available");
    }
}



// Game constants
const CANVAS_WIDTH = 900;
const CANVAS_HEIGHT = 600;
const CHARACTER_SIZE = 90;
const PROJECTILE_SIZE = 10;
const CHARACTER_SPEED = 200; // pixels per second
const BASE_FIRE_INTERVAL = 1.0; // seconds
const PROJECTILE_SPEED_MIN = 80;
const PROJECTILE_SPEED_MAX = 120;
const RAPID_FIRE_DURATION = 1.5; // seconds of 10x speed at game start

// Game state
let gameRunning = true;
let gameWinner = null;
let keysPressed = {};
let lastTime = 0;
let gameStartTime = 0;
let isRapidFireMode = true;

// Hit effects
const particles = [];
const collisionBursts = [];

// Character class
class Character {
    constructor(name, color, x, yStart, projectileColor, upKey, downKey, visualSize = CHARACTER_SIZE) {
        this.name = name;
        this.color = color;
        this.x = x;
        this.y = yStart;
        this.projectileColor = projectileColor;
        this.upKey = upKey;
        this.downKey = downKey;
        this.power = 50;
        this.timeSinceLastFire = 0;
        this.size = CHARACTER_SIZE; // Collision size - always the same for fair gameplay
        this.visualSize = visualSize; // Visual/image size - can vary
        this.image = null; // For future PNG support
        this.mouthOpenImage = null; // For special shot animation
        this.hitFlashTime = 0; // For hit effect
        this.specialShotCooldown = 0; // Cooldown for special shots
        this.specialShotReady = true;
        this.mouthOpenTime = 0; // Duration to show mouth open image
    }

    getFireInterval() {
        const baseInterval = BASE_FIRE_INTERVAL / (1 + this.power / 50);
        // 10x speed during rapid fire mode
        return isRapidFireMode ? baseInterval / 10 : baseInterval;
    }

    update(dt, keysPressed) {
        // Handle movement
        if (keysPressed[this.upKey]) {
            this.y -= CHARACTER_SPEED * dt;
        }
        if (keysPressed[this.downKey]) {
            this.y += CHARACTER_SPEED * dt;
        }

        // Keep character within canvas bounds
        this.y = Math.max(this.size / 2, Math.min(CANVAS_HEIGHT - this.size / 2, this.y));

        // Update firing timer
        this.timeSinceLastFire += dt;

        // Update hit flash effect
        if (this.hitFlashTime > 0) {
            this.hitFlashTime -= dt;
        }

        // Update special shot cooldown
        if (this.specialShotCooldown > 0) {
            this.specialShotCooldown -= dt;
            if (this.specialShotCooldown <= 0) {
                this.specialShotReady = true;
            }
        }

        // Update mouth open timer
        if (this.mouthOpenTime > 0) {
            this.mouthOpenTime -= dt;
        }
    }

    fireIfReady(dt) {
        if (this.timeSinceLastFire >= this.getFireInterval()) {
            this.timeSinceLastFire = 0;
            return this.createProjectile();
        }
        return null;
    }

    createProjectile() {
        // Determine shooting direction based on character position
        let angle;
        const speed = PROJECTILE_SPEED_MIN + Math.random() * (PROJECTILE_SPEED_MAX - PROJECTILE_SPEED_MIN);
        
        if (this.x < CANVAS_WIDTH / 2) {
            // Left character (Moist Mogul) - shoot generally rightward
            // Angle range: -60° to +60° but avoid exactly 0° (horizontal)
            const minAngle = -Math.PI / 3; // -60 degrees
            const maxAngle = Math.PI / 3;  // +60 degrees
            angle = minAngle + Math.random() * (maxAngle - minAngle);
            
            // Avoid shooting exactly horizontal (0 degrees)
            if (Math.abs(angle) < 0.1) {
                angle = angle < 0 ? -0.1 : 0.1;
            }
        } else {
            // Right character (Choco Queen) - shoot generally leftward  
            // Angle range: 120° to 240° but avoid exactly 180° (horizontal)
            const minAngle = (2 * Math.PI) / 3; // 120 degrees
            const maxAngle = (4 * Math.PI) / 3; // 240 degrees
            angle = minAngle + Math.random() * (maxAngle - minAngle);
            
            // Avoid shooting exactly horizontal (180 degrees)
            if (Math.abs(angle - Math.PI) < 0.1) {
                angle = angle < Math.PI ? Math.PI - 0.1 : Math.PI + 0.1;
            }
        }
        
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;

        return new Projectile(this, this.x, this.y, vx, vy, this.projectileColor);
    }

    createSpecialShot() {
        if (!this.specialShotReady) return null;
        
        this.specialShotReady = false;
        this.specialShotCooldown = 3.0; // 3 second cooldown
        
        // Trigger mouth open animation
        this.mouthOpenTime = 0.5; // Show mouth open for 500ms
        
        // Play special shot sound
        playSpecialShotSound(this);
        
        // Create horizontal shot toward opponent
        let vx, vy = 0;
        const speed = 150; // Slower than regular projectiles but more powerful
        
        if (this.x < CANVAS_WIDTH / 2) {
            // Moist Mogul shoots right
            vx = speed;
        } else {
            // Choco Queen shoots left
            vx = -speed;
        }
        
        return new Projectile(this, this.x, this.y, vx, vy, this.projectileColor, true); // true = special shot
    }

    drawImageIfLoaded(ctx) {
        // Choose which image to display
        let imageToUse = this.image;
        
        // If mouth is open (during special shot) and mouth open image is loaded, use that
        if (this.mouthOpenTime > 0 && this.mouthOpenImage && this.mouthOpenImage.complete) {
            imageToUse = this.mouthOpenImage;
        }
        
        if (imageToUse && imageToUse.complete) {
            ctx.drawImage(imageToUse, this.x - this.visualSize / 2, this.y - this.visualSize / 2, this.visualSize, this.visualSize);
            return true;
        }
        return false;
    }

    draw(ctx) {
        // Apply hit flash effect
        const isFlashing = this.hitFlashTime > 0;
        
        // Try to draw image first, fallback to rectangle
        if (!this.drawImageIfLoaded(ctx)) {
            ctx.fillStyle = isFlashing ? '#ffffff' : this.color;
            ctx.fillRect(this.x - this.visualSize / 2, this.y - this.visualSize / 2, this.visualSize, this.visualSize);
        }
        
        // Add hit glow effect
        if (isFlashing) {
            ctx.shadowColor = '#ffffff';
            ctx.shadowBlur = 20;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.fillRect(this.x - this.size / 2 - 5, this.y - this.size / 2 - 5, this.size + 10, this.size + 10);
            ctx.shadowBlur = 0;
        }
    }

    takeDamage(damage = 5) {
        this.power = Math.max(0, this.power - damage);
        
        // Trigger hit effects
        this.hitFlashTime = 0.15; // Flash for 150ms
        createHitParticles(this.x, this.y, this.color);
        
        // Play hit sound
        playHitSound();
        
        if (this.power === 0) {
            gameRunning = false;
            gameWinner = this.name === 'Moist Mogul' ? 'Choco Queen' : 'Moist Mogul';
        }
    }

    gainPower() {
        this.power = Math.min(100, this.power + 5);
    }

    getBounds() {
        return {
            left: this.x - this.size / 2,
            right: this.x + this.size / 2,
            top: this.y - this.size / 2,
            bottom: this.y + this.size / 2
        };
    }
}

// Projectile class
class Projectile {
    constructor(owner, x, y, vx, vy, color, isSpecial = false) {
        this.owner = owner;
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.isSpecial = isSpecial;
        this.size = isSpecial ? PROJECTILE_SIZE * 3 : PROJECTILE_SIZE; // Special shots are 3x larger
        this.damage = isSpecial ? 10 : 5; // Special shots do double damage
        this.active = true;
    }

    update(dt) {
        if (!this.active) return;

        // Update position
        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Bounce off canvas edges (elastic collision)
        if (this.x - this.size / 2 <= 0 || this.x + this.size / 2 >= CANVAS_WIDTH) {
            this.vx = -this.vx;
            this.x = Math.max(this.size / 2, Math.min(CANVAS_WIDTH - this.size / 2, this.x));
        }
        if (this.y - this.size / 2 <= 0 || this.y + this.size / 2 >= CANVAS_HEIGHT) {
            this.vy = -this.vy;
            this.y = Math.max(this.size / 2, Math.min(CANVAS_HEIGHT - this.size / 2, this.y));
        }
    }

    draw(ctx) {
        if (!this.active) return;

        if (this.isSpecial) {
            // Draw emoji for special shots
            const emoji = this.owner.name === 'Moist Mogul' ? '🧊' : '🍫';
            const fontSize = this.size * 2; // Make emoji bigger than the collision circle
            
            ctx.font = `${fontSize}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(emoji, this.x, this.y);
        } else {
            // Draw regular colored circle for normal projectiles
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size / 2, 0, 2 * Math.PI);
            ctx.fill();
        }
    }

    getBounds() {
        return {
            left: this.x - this.size / 2,
            right: this.x + this.size / 2,
            top: this.y - this.size / 2,
            bottom: this.y + this.size / 2
        };
    }

    destroy() {
        this.active = false;
    }
}

// Particle class for hit effects
class Particle {
    constructor(x, y, vx, vy, color, life) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.life = life;
        this.maxLife = life;
        this.size = 3 + Math.random() * 4;
    }

    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life -= dt;
        
        // Add gravity
        this.vy += 100 * dt;
        
        // Fade out
        this.alpha = this.life / this.maxLife;
    }

    draw(ctx) {
        if (this.life <= 0) return;
        
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
    }

    isDead() {
        return this.life <= 0;
    }
}

// Collision burst class for projectile collisions
class CollisionBurst {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.life = 0.2; // Short burst duration
        this.maxLife = 0.2;
        this.maxRadius = 25;
    }

    update(dt) {
        this.life -= dt;
    }

    draw(ctx) {
        if (this.life <= 0) return;
        
        const progress = 1 - (this.life / this.maxLife);
        const alpha = this.life / this.maxLife; // Fade out
        const radius = this.maxRadius * progress; // Expand outward
        
        ctx.save();
        ctx.globalAlpha = alpha;
        
        // Create glowing effect with gradient
        const gradient = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, radius);
        gradient.addColorStop(0, '#ffffff');
        gradient.addColorStop(0.5, '#ffff00');
        gradient.addColorStop(1, 'rgba(255, 255, 0, 0)');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(this.x, this.y, radius, 0, 2 * Math.PI);
        ctx.fill();
        
        ctx.restore();
    }

    isDead() {
        return this.life <= 0;
    }
}

// Hit effect functions
function createHitParticles(x, y, color) {
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * 2 * Math.PI;
        const speed = 50 + Math.random() * 100;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const life = 0.5 + Math.random() * 0.5;
        
        particles.push(new Particle(x, y, vx, vy, color, life));
    }
}

function createProjectileCollisionEffect(x, y) {
    // Create a simple glowing burst effect
    collisionBursts.push(new CollisionBurst(x, y));
}

// Game objects
const moistMogul = new Character('Moist Mogul', '#00ffff', 100, CANVAS_HEIGHT / 2, '#00ffff', 'KeyW', 'KeyS');
const chocoQueen = new Character('Choco Queen', '#8b4513', 800, CANVAS_HEIGHT / 2, '#8b4513', 'ArrowUp', 'ArrowDown', 113); // 25% larger than default
const projectiles = [];

// Load character images
moistMogul.image = new Image();
moistMogul.image.src = 'images/moist_mogul.png';

chocoQueen.image = new Image();
chocoQueen.image.src = 'images/choco_queen.png';

// Load mouth-open images for special shots
moistMogul.mouthOpenImage = new Image();
moistMogul.mouthOpenImage.src = 'images/moist_mogul_open.png';

chocoQueen.mouthOpenImage = new Image();
chocoQueen.mouthOpenImage.src = 'images/choco_queen_open.png';

// Collision detection
function checkRectCircleCollision(rect, circle) {
    const dx = Math.max(rect.left, Math.min(circle.x, rect.right)) - circle.x;
    const dy = Math.max(rect.top, Math.min(circle.y, rect.bottom)) - circle.y;
    return (dx * dx + dy * dy) <= (circle.size / 2) * (circle.size / 2);
}

function checkProjectileCollisions() {
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const proj = projectiles[i];
        if (!proj.active) continue;

        // Check collision with characters (but not with own shooter)
        if (proj.owner !== moistMogul) {
            if (checkRectCircleCollision(moistMogul.getBounds(), proj)) {
                proj.destroy();
                moistMogul.takeDamage(proj.damage);
                proj.owner.gainPower();
                projectiles.splice(i, 1);
                continue;
            }
        }

        if (proj.owner !== chocoQueen) {
            if (checkRectCircleCollision(chocoQueen.getBounds(), proj)) {
                proj.destroy();
                chocoQueen.takeDamage(proj.damage);
                proj.owner.gainPower();
                projectiles.splice(i, 1);
                continue;
            }
        }

        // Check projectile vs projectile collisions
        for (let j = i - 1; j >= 0; j--) {
            const otherProj = projectiles[j];
            if (!otherProj.active) continue;

            // Ice cube vs chocolate collision (special shots don't collide with regular projectiles)
            if (proj.owner !== otherProj.owner && !proj.isSpecial && !otherProj.isSpecial) {
                const dx = proj.x - otherProj.x;
                const dy = proj.y - otherProj.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                if (distance < (proj.size + otherProj.size) / 2) {
                    // Create collision effect at the midpoint between projectiles
                    const collisionX = (proj.x + otherProj.x) / 2;
                    const collisionY = (proj.y + otherProj.y) / 2;
                    createProjectileCollisionEffect(collisionX, collisionY);
                    
                    proj.destroy();
                    otherProj.destroy();
                    projectiles.splice(i, 1);
                    projectiles.splice(j, 1);
                    i--; // Adjust index since we removed two items
                    break;
                }
            }
        }
    }

    // Remove inactive projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
        if (!projectiles[i].active) {
            projectiles.splice(i, 1);
        }
    }
}

// Input handling
document.addEventListener('keydown', (e) => {
    // Prevent default behavior for game control keys to stop screen scrolling
    if (e.code === 'KeyW' || e.code === 'KeyS' || 
        e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
        e.code === 'KeyD' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
    }
    keysPressed[e.code] = true;
});

document.addEventListener('keyup', (e) => {
    // Prevent default behavior for game control keys
    if (e.code === 'KeyW' || e.code === 'KeyS' || 
        e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
        e.code === 'KeyD' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
    }
    keysPressed[e.code] = false;
});

// Drawing functions
function drawPowerDisplay() {
    ctx.font = '18px Arial';
    ctx.fillStyle = 'white';
    
    // Power bar dimensions
    const barWidth = 200;
    const barHeight = 20;
    const barY = 35;
    
    // Moist Mogul power (top-left)
    ctx.textAlign = 'left';
    ctx.fillText(`Moist Power: ${moistMogul.power}`, 10, 25);
    
    // Special shot indicator for Moist Mogul
    ctx.fillStyle = moistMogul.specialShotReady ? '#00ff00' : '#666';
    ctx.fillText(`Ice Blast (D): ${moistMogul.specialShotReady ? 'READY' : Math.ceil(moistMogul.specialShotCooldown).toString() + 's'}`, 10, 70);
    
    // Moist Mogul power bar
    const moistBarX = 10;
    // Background bar
    ctx.fillStyle = '#333';
    ctx.fillRect(moistBarX, barY, barWidth, barHeight);
    // Power level bar
    ctx.fillStyle = '#00ffff';
    const moistPowerWidth = (moistMogul.power / 100) * barWidth;
    ctx.fillRect(moistBarX, barY, moistPowerWidth, barHeight);
    // Bar border
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1;
    ctx.strokeRect(moistBarX, barY, barWidth, barHeight);
    
    // Choco Queen power (top-right)
    ctx.fillStyle = 'white';
    ctx.textAlign = 'right';
    ctx.fillText(`Choco Power: ${chocoQueen.power}`, CANVAS_WIDTH - 10, 25);
    
    // Special shot indicator for Choco Queen
    ctx.fillStyle = chocoQueen.specialShotReady ? '#00ff00' : '#666';
    ctx.fillText(`Choco Bomb (Shift): ${chocoQueen.specialShotReady ? 'READY' : Math.ceil(chocoQueen.specialShotCooldown).toString() + 's'}`, CANVAS_WIDTH - 10, 70);
    
    // Choco Queen power bar
    const chocoBarX = CANVAS_WIDTH - 10 - barWidth;
    // Background bar
    ctx.fillStyle = '#333';
    ctx.fillRect(chocoBarX, barY, barWidth, barHeight);
    // Power level bar
    ctx.fillStyle = '#8b4513';
    const chocoPowerWidth = (chocoQueen.power / 100) * barWidth;
    ctx.fillRect(chocoBarX, barY, chocoPowerWidth, barHeight);
    // Bar border
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1;
    ctx.strokeRect(chocoBarX, barY, barWidth, barHeight);
}

function drawWinMessage() {
    if (gameWinner) {
        ctx.font = 'bold 48px Arial';
        ctx.fillStyle = '#ffff00';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        
        const message = `${gameWinner} Wins!`;
        ctx.strokeText(message, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
        ctx.fillText(message, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
    }
}

// Game loop
function gameLoop(currentTime) {
    const dt = (currentTime - lastTime) / 1000; // Convert to seconds
    lastTime = currentTime;

    // Initialize game start time on first frame
    if (gameStartTime === 0) {
        gameStartTime = currentTime;
    }

    // Check if rapid fire period has ended
    if (isRapidFireMode && (currentTime - gameStartTime) / 1000 >= RAPID_FIRE_DURATION) {
        isRapidFireMode = false;
    }

    // Clear canvas
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    if (gameRunning) {
        // Update characters
        moistMogul.update(dt, keysPressed);
        chocoQueen.update(dt, keysPressed);

        // Fire projectiles
        const moistProjectile = moistMogul.fireIfReady(dt);
        if (moistProjectile) projectiles.push(moistProjectile);

        const chocoProjectile = chocoQueen.fireIfReady(dt);
        if (chocoProjectile) projectiles.push(chocoProjectile);

        // Fire special shots
        if (keysPressed['KeyD']) {
            const moistSpecial = moistMogul.createSpecialShot();
            if (moistSpecial) {
                projectiles.push(moistSpecial);
                keysPressed['KeyD'] = false; // Prevent holding the key
            }
        }

        if (keysPressed['ShiftLeft'] || keysPressed['ShiftRight']) {
            const chocoSpecial = chocoQueen.createSpecialShot();
            if (chocoSpecial) {
                projectiles.push(chocoSpecial);
                keysPressed['ShiftLeft'] = false;
                keysPressed['ShiftRight'] = false; // Prevent holding the key
            }
        }

        // Update projectiles
        projectiles.forEach(proj => proj.update(dt));

        // Check collisions
        checkProjectileCollisions();
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update(dt);
        if (particles[i].isDead()) {
            particles.splice(i, 1);
        }
    }

    // Update collision bursts
    for (let i = collisionBursts.length - 1; i >= 0; i--) {
        collisionBursts[i].update(dt);
        if (collisionBursts[i].isDead()) {
            collisionBursts.splice(i, 1);
        }
    }

    // Draw everything
    moistMogul.draw(ctx);
    chocoQueen.draw(ctx);
    projectiles.forEach(proj => proj.draw(ctx));
    particles.forEach(particle => particle.draw(ctx));
    collisionBursts.forEach(burst => burst.draw(ctx));
    drawPowerDisplay();
    drawWinMessage();

    requestAnimationFrame(gameLoop);
}

// Start the game
requestAnimationFrame(gameLoop);