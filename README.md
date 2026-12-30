# All Travel

일정, 장소, 준비물, 경비를 일행과 함께 보는 여행 앱입니다. 휴대폰 홈 화면에 설치해서 쓰고, 한 번 열어 두면 인터넷 없이도 열립니다.

- `src/` 화면(`app.js`, `style.css`, `body.html`)과 Firebase 연결(`store.js`), 오프라인 보관(`sw.js`)
- `firestore.rules` 여행마다 초대받은 사람만 읽고 고칠 수 있게 하는 규칙
- `icons/` 앱 아이콘 원본. 지금은 `sunset`(노을)을 쓰고 `purple`(보라), `sky`(하늘)는 예비. `python3 scripts/icons.py purple`로 바꿈
- `npm test` 시험용 Firebase(에뮬레이터)에서 규칙과 화면을 점검. JDK 25와 Chrome 필요
- `npm run deploy` Firebase에 배포. `MAPS_KEY` 환경 변수를 주면 앱 안 구글 지도가 켜짐

이 저장소는 공개되어 있으니 실제 여행 파일(예약, 금액)을 넣지 마세요. 앱의 "파일 가져오기"로만 넣습니다.
