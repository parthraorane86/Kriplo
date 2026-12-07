import re
from typing import Tuple

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False

SERVICE_EXAMPLES = [
    "water is leaking from my bathroom tap",
    "my fan is running at slow speed",
    "the fan is not working",
    "my ac is running but not cooling",
    "kitchen sink pipe burst need plumber",
    "switchboard sparking need electrician",
    "fridge is not cooling properly",
    "washing machine spinning noise repair",
    "geyser not heating water",
    "ro water purifier filter replacement",
    "need a carpenter to fix broken door lock",
    "wall dampness waterproofing and painting",
    "need a verified home nurse for daily wound dressing",
    "looking for elderly caretaker for grandmother after knee surgery",
    "need a physiotherapist at home for knee rehab",
    "babysitter nanny for toddler at home",
    "home blood sample lab test pickup",
    "need a math tutor for class 10 cbse",
    "looking for python coding home tutor for my son",
    "looking for morning dog walker for labrador",
    "pet groomer at home for dog bath",
    "need deep cleaning for 2bhk apartment",
    "sofa shampooing and overhead water tank cleaning",
    "cockroach pest control treatment for kitchen",
    "home cook needed for morning and evening meals",
    "packers and movers for 2bhk shifting in pune",
    "salon haircut and spa at home",
    "need an on demand car driver for airport trip",
    "doorstep foam car wash in parking",
    "laptop screen repair cctv camera or locksmith key maker",
    "my bike tyre got punctured need mechanic",
    "car battery dead need jumpstart mechanic",
    "scooter activa not starting need bike mechanic",
    "car brake pad noise and engine oil change servicing",
]

OFF_TOPIC_EXAMPLES = [
    "give me python code for adding two numbers",
    "write a python program to sort a list",
    "write java code for fibonacci series",
    "how to reverse a string in c++",
    "solve 2x^2 + 5x + 3",
    "what is the derivative of sin x",
    "explain quantum physics in simple words",
    "write a poem about rain",
    "write an essay on climate change",
    "tell me a funny joke",
    "who is the prime minister of india",
    "what is the capital of france",
    "who won the cricket world cup",
    "give me a recipe for paneer butter masala",
    "translate hello to spanish",
    "summarize the french revolution",
    "what is the weather in pune today",
    "recommend a good bollywood movie",
    "how does blockchain work",
    "create an sql query to join two tables",
    "debug my javascript react hook error",
    "write html css code for a login page",
    "who invented the telephone",
    "best places to visit in goa",
]

CODE_OR_MATH_REGEX = [
    r"\b(python|java|c\+\+|javascript|html|css|sql)\s+(code|program|script|function)\b",
    r"\b(write|give me|generate)\s+(a\s+)?(code|program|script|algorithm|essay|poem|story|joke)\b",
    r"\bsolve\b.*[xXyY0-9=+\-^]",
    r"\b(capital of|prime minister|president of|who invented|weather in|cricket score)\b",
]

SERVICE_OVERRIDE_WORDS = [
    "tutor", "teacher", "coach", "plumber", "electrician", "carpenter", "nurse",
    "caretaker", "physio", "babysitter", "nanny", "lab", "cook", "movers", "packer",
    "driver", "cleaner", "cleaning", "pest", "walker", "groomer", "vet", "salon",
    "wash", "paint", "waterproof", "purifier", "ro ", "cctv", "locksmith", "key",
    "repair", "technician", "leaking", "not cooling", "not working", "slow", "fan",
    "ac", "fridge", "geyser", "tap", "pipe", "switchboard", "wiring", "sofa", "tank",
    "mechanic", "puncture", "tyre", "tire", "bike", "scooter", "activa", "car",
    "battery", "jumpstart", "brake", "clutch", "engine", "breakdown", "oil change",
]


class LocalQueryGatekeeper:
    def __init__(self) -> None:
        self.model = None
        self.vectorizer = None
        if HAS_SKLEARN:
            X_text = SERVICE_EXAMPLES + OFF_TOPIC_EXAMPLES
            y = [1] * len(SERVICE_EXAMPLES) + [0] * len(OFF_TOPIC_EXAMPLES)
            self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
            X = self.vectorizer.fit_transform(X_text)
            self.model = LogisticRegression(C=3.0, max_iter=500)
            self.model.fit(X, y)

    def classify(self, query: str) -> Tuple[bool, float, str]:
        q = query.strip().lower()
        has_service_intent = any(w in q for w in SERVICE_OVERRIDE_WORDS)
        if not has_service_intent:
            for pat in CODE_OR_MATH_REGEX:
                if re.search(pat, q):
                    return False, 0.99, "local_gatekeeper (regex)"
        if self.model is not None and self.vectorizer is not None:
            vec = self.vectorizer.transform([q])
            probs = self.model.predict_proba(vec)[0]
            service_prob = float(probs[1])
            if service_prob < 0.42 and not has_service_intent:
                return False, round(1.0 - service_prob, 2), "local_ml_gatekeeper (TF-IDF+LR)"
            return True, round(service_prob, 2), "local_ml_gatekeeper (TF-IDF+LR)"
        return (True if has_service_intent else False), 0.75, "local_gatekeeper"


gatekeeper = LocalQueryGatekeeper()
