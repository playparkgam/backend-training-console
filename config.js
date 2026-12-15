// Supabase 연결 (D-040). 공개 키(publishable)만 넣는다. secret / service_role 키와 DB 비밀번호는 절대 넣지 않는다.
// Unity 쪽 Assets/Units/Resources/CloudConfig.json 과 같은 값.
export const SUPABASE_URL = "https://gxxiknttmtfzdxwlzmak.supabase.co";
export const SUPABASE_KEY = "sb_publishable_tUAvCKncnQDNhyCTNdnGwQ_15TDhkjC";
export const EQUIPMENT = "die_bonder";
/** 자동 새로 고침 간격(초). Unity 콘솔의 클라우드 값과 같다. */
export const REFRESH_SECONDS = 5;
