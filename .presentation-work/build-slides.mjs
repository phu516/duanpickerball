import { makeSpeakerNotesParagraphs } from 'file:///C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations/container_tools/artifact_tool_utils.mjs';
import fs from 'node:fs/promises';

const C = { blue:'#006B9D', dark:'#153B4D', ink:'#192426', muted:'#617884', pale:'#F5F8FA', line:'#D6E4EC', light:'#E7F3FC', white:'#FFFFFF' };
const TEMP='C:/Users/nguye/AppData/Local/Temp/';
const product=TEMP+'codex-clipboard-9ee68c09-9168-427b-a8bb-c0def233ed78.png';
const shop=TEMP+'codex-clipboard-ce01fb68-c16b-461d-8aa5-7212482d0a73.png';
const header=TEMP+'codex-clipboard-db98f685-9f80-4f79-b969-61eab38d4ae7.png';
const imageBytes=Object.fromEntries(await Promise.all([product,shop,header].map(async path=>[path,new Uint8Array(await fs.readFile(path))])));

function text(slide,name,value,x,y,w,h,size=18,color=C.ink,bold=false) {
  const s=slide.shapes.add({name,geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{style:'solid',fill:'none',width:0}});
  s.text=value;
  s.text.style={fontFamily:'Arial',fontSize:`${size}pt`,color,bold,verticalAlignment:'top',insets:0};
  return s;
}
function rect(s,x,y,w,h,fill) {return s.shapes.add({geometry:'rect',position:{left:x,top:y,width:w,height:h},fill,line:{style:'solid',fill:'none',width:0}});}
function photo(s,path,x,y,w,h,crop) {return s.images.add({blob:imageBytes[path],contentType:'image/png',fit:'cover',crop,position:{left:x,top:y,width:w,height:h},alt:'Giao diện thực tế PickleZone do chủ dự án cung cấp'});}
function notes(s,cue,sources=[]) {
  s.speakerNotes.text=makeSpeakerNotesParagraphs({cues:[cue],sources:['Danh sách chức năng do chủ dự án cung cấp trong cuộc trao đổi ngày 08/12/2026.',...sources]});
}
function base(p,title,section,num,subtitle) {
  const s=p.slides.add({width:1280,height:720}); s.background.fill=C.pale;
  rect(s,0,0,1280,10,C.blue);
  text(s,'Section',section,64,40,1120,24,11,C.muted);
  text(s,'Title',title,64,83,1152,62,32,C.dark,true);
  if(subtitle) text(s,'Subtitle',subtitle,64,155,1140,60,17,C.muted);
  text(s,'Brand','PickleZone',64,672,200,28,13,C.blue,true);
  text(s,'Page number',String(num).padStart(2,'0'),1173,672,45,24,11,C.muted);
  return s;
}
function blocks(s,items,x=64,y=250,w=550,gap=126) {
  items.forEach((a,i)=> { const yy=y+i*gap; rect(s,x,yy,4,64,C.blue); text(s,'Panel heading',a[0],x+20,yy,w-20,38,20,C.dark,true); text(s,'Body',a[1],x+20,yy+42,w-22,gap-44,17,C.muted); });
}
function column(s,heading,body,x,y,w=510) {
 text(s,'Panel heading',heading,x,y,w,44,23,C.dark,true); rect(s,x,y+52,w,2,C.line); text(s,'Body',body,x,y+79,w,230,18,C.muted);
}
function steps(s,items,y=280) {
  const w=(1152-(items.length-1)*28)/items.length;
  items.forEach((a,i)=> {let x=64+i*(w+28); rect(s,x,y,w,9,C.blue); text(s,'Panel heading',a[0],x,y+32,w,65,21,C.dark,true); text(s,'Body',a[1],x,y+112,w,190,17,C.muted);});
}

export async function build({presentation:p,input}) {
  if(input.start===0) {
    p.slides.keep([]);
    const s=p.slides.add({width:1280,height:720});s.background.fill=C.blue;
    photo(s,product,640,0,640,720,{left:0.04,top:0.265,right:0.52,bottom:0.025});
    text(s,'Title','PickleZone',64,159,555,95,52,C.white,true);
    text(s,'Subtitle','Hệ thống đặt sân\nvà dịch vụ pickleball',68,274,510,148,29,C.white);
    text(s,'Audience','Tổng quan chức năng\nKhách hàng và Admin',68,484,500,91,20,C.white);
    text(s,'Date','08 tháng 12 năm 2026',68,643,500,32,13,C.white).text.italic=true;
    notes(s,'Giới thiệu dự án qua hai nhóm sử dụng. Nội dung mô tả phạm vi chức năng theo danh sách chủ dự án đã xác nhận.',['Ảnh sản phẩm lấy từ ảnh chụp website PickleZone do chủ dự án gửi. https://picklezone.io.vn/']);
  }
  for(let n=Math.max(input.start,1);n<input.end;n++) {
    let s;
    switch(n) {
    case 1:
      s=base(p,'Tổng quan dự án','GIỚI THIỆU',2,'Khách hàng sử dụng dịch vụ trực tuyến, Admin vận hành hoạt động tại sân');
      column(s,'Dịch vụ dành cho khách hàng','Khách hàng kiểm tra lịch trống, đặt sân và thanh toán cọc.\n\nCửa hàng hỗ trợ mua sản phẩm và chọn cách nhận phù hợp.\n\nHồ sơ Elo, tìm trận và giải đấu bổ sung hoạt động thi đấu.',64,265,530);
      column(s,'Vận hành của Admin','Admin tra cứu phiếu để đối chiếu khách, sân và giờ chơi.\n\nCác nghiệp vụ nhận sân, đổi giờ và trả sân cập nhật trên phiếu.\n\nLịch sử xử lý hỗ trợ kiểm tra khi có thắc mắc.',686,265,530);
      notes(s,'Dẫn dắt từ nhu cầu của khách hàng đến công việc vận hành. Phiếu đặt sân là thông tin kết nối hai bên.');break;
    case 2:
      s=base(p,'Hai tác nhân của hệ thống','PHẠM VI SỬ DỤNG',3,'Khách hàng và Admin cùng theo dõi thông tin liên quan đến lượt đặt sân');
      rect(s,64,253,530,305,C.white);rect(s,686,253,530,305,C.light);
      column(s,'Khách hàng','Quản lý tài khoản và hồ sơ cá nhân.\n\nĐặt sân, mua hàng, tìm đối thủ và đăng ký giải đấu.',88,278,480);
      column(s,'Admin','Tra cứu và xử lý phiếu đặt sân.\n\nTiếp nhận khách, nhận sân, đổi giờ, trả sân và kiểm tra lịch sử.',710,278,480);
      text(s,'Shared record','Phiếu đặt sân lưu khách, sân, thời gian chơi và trạng thái xử lý',88,588,1100,45,20,C.blue,true);
      notes(s,'Trình bày vai trò theo cách tổ chức của chủ dự án. Các thao tác vận hành tại sân thuộc Admin.');break;
    case 3:
      s=base(p,'Các nhóm chức năng chính','BẢN ĐỒ CHỨC NĂNG',4,'Nội dung trình bày đi từ thao tác của khách hàng đến quy trình xử lý của Admin');
      blocks(s,[['Tài khoản và hồ sơ','Đăng ký, OTP, đăng nhập, khôi phục mật khẩu, hồ sơ cá nhân.'],['Đặt sân và thanh toán cọc','Lịch trống, tạo phiếu, giữ chỗ, QR/payOS và tra cứu.'],['Cửa hàng và đơn hàng','Sản phẩm, giỏ hàng, cách nhận và theo dõi đơn.']],64,250,535,120);
      blocks(s,[['Elo và tìm trận','Đăng ký hoặc liên kết hồ sơ, nhận diện, hàng chờ ghép trận.'],['Giải đấu','Thông tin, lịch giải và gửi đăng ký khi mở nhận.'],['Admin vận hành sân','Tra phiếu, nhận sân, đổi giờ, trả sân và lịch sử.']],686,250,530,120);
      notes(s,'Có thể giới thiệu nhanh sáu nhóm trước khi đi sâu. Các phần trình bày sau giữ cùng thứ tự.');break;
    case 4:
      s=base(p,'Trang chủ và điều hướng','KHÁCH HÀNG',5,'Khách hàng tiếp cận các dịch vụ chính từ giao diện PickleZone');
      photo(s,header,64,240,1152,80,{left:0.027,top:0.04,right:0.04,bottom:0.88});
      column(s,'Nội dung trên trang chủ','Xem thông tin sân và sản phẩm nổi bật.\n\nXem banner giới thiệu giải đấu và thông tin liên quan.',64,382,530);
      column(s,'Truy cập dịch vụ','Mở khu vực đặt sân, cửa hàng hoặc tìm trận.\n\nTruy cập giỏ hàng và hồ sơ tài khoản từ thanh điều hướng.',686,382,530);
      notes(s,'Ảnh minh họa thanh điều hướng cho thấy các lối vào chức năng. Phần nội dung trang chủ trình bày theo danh sách đã xác nhận.',['Thanh điều hướng trong ảnh chụp PickleZone do chủ dự án gửi. https://picklezone.io.vn/']);break;
    case 5:
      s=base(p,'Tài khoản và hồ sơ cá nhân','KHÁCH HÀNG',6,'Tài khoản kết nối thông tin đặt sân, giỏ hàng và hồ sơ Elo của khách hàng');
      steps(s,[['Đăng ký và xác minh','Tạo tài khoản.\n\nXác minh email bằng OTP và yêu cầu gửi lại mã khi cần.'],['Đăng nhập và khôi phục','Đăng nhập, đăng xuất.\n\nYêu cầu đặt lại mật khẩu khi quên mật khẩu.'],['Xem hồ sơ cá nhân','Xem thông tin tài khoản.\n\nKiểm tra điểm, hạng và số trận của hồ sơ Elo đã liên kết.']],255);
      notes(s,'Giải thích xác minh email trong quá trình đăng ký và vai trò của hồ sơ Elo khi đã liên kết tài khoản.');break;
    case 6:
      s=base(p,'Xem sân và lịch trống','KHÁCH HÀNG',7,'Khách hàng kiểm tra khung giờ còn trống trước khi tạo phiếu');
      steps(s,[['Xem thông tin sân','Mở danh sách sân.\n\nXem chi tiết của sân muốn đặt.'],['Chọn ngày chơi','Chọn ngày dự kiến.\n\nKiểm tra các khung giờ còn trống trong ngày.'],['Chọn thời gian','Chọn sân và thời gian chơi.\n\nXem giá dự kiến để tiếp tục đặt sân.']],255);
      notes(s,'Làm rõ việc chọn ngày và kiểm tra lịch trống diễn ra trước bước tạo phiếu đặt sân.');break;
    case 7:
      s=base(p,'Tạo phiếu đặt sân và giữ chỗ','KHÁCH HÀNG',8,'Phiếu ghi nhận lựa chọn sân, thời gian và thông tin người đặt');
      blocks(s,[['Chọn sân và giờ chơi','Khách hàng xác nhận sân cùng khoảng thời gian muốn sử dụng.'],['Nhập thông tin người đặt','Cung cấp thông tin để nhận diện và liên hệ về lượt đặt sân.'],['Tạo phiếu và giữ chỗ','Hệ thống tạo phiếu, giữ khung giờ trong lúc chờ thanh toán cọc.']],64,250,660,124);
      rect(s,806,250,410,334,C.light);
      text(s,'Panel heading','Thông tin trên phiếu',834,280,350,45,23,C.dark,true);
      text(s,'Body','Khách đặt sân\n\nSân và thời gian chơi\n\nGiá dự kiến\n\nTrạng thái đặt sân',834,348,345,240,18,C.muted);
      notes(s,'Dùng sơ đồ nội dung phiếu để giải thích thông tin Admin sẽ đối chiếu khi khách đến sân.');break;
    case 8:
      s=base(p,'Đặt cọc và tra cứu phiếu','KHÁCH HÀNG',9,'Khách hàng theo dõi kết quả thanh toán và tình trạng lượt đặt sân');
      column(s,'Thanh toán cọc','Thanh toán bằng QR/payOS theo thông tin trên phiếu.\n\nTheo dõi kết quả để biết khoản thanh toán đã được ghi nhận.',64,260,530);
      column(s,'Tra cứu và nhả chỗ','Mở chi tiết phiếu và thông tin khoản thanh toán.\n\nKhách hàng có thể nhả chỗ đang giữ khi chưa thanh toán.',686,260,530);
      rect(s,64,563,1152,60,C.light);
      text(s,'Callout','Trạng thái phiếu và thanh toán giúp khách hàng theo dõi lượt đặt sân',85,579,1106,35,19,C.blue,true);
      notes(s,'Giới thiệu QR/payOS như phương thức thanh toán đã được chủ dự án liệt kê. Nhả chỗ áp dụng cho chỗ đang giữ khi chưa thanh toán.');break;
    case 9:
      s=base(p,'Cửa hàng và danh mục sản phẩm','KHÁCH HÀNG',10,'Tìm sản phẩm phù hợp và kiểm tra thông tin trước khi thêm vào giỏ');
      photo(s,shop,64,242,740,374,{left:0.025,top:0.055,right:0.04,bottom:0.16});
      blocks(s,[['Tìm và lọc','Duyệt danh sách, tìm theo từ khóa và lọc danh mục.'],['Xem thông tin','Kiểm tra hình ảnh, mô tả, giá và số lượng còn bán.'],['Chọn phiên bản','Chọn phiên bản phù hợp trước khi thêm vào giỏ.']],846,247,370,126);
      notes(s,'Ảnh minh họa danh sách sản phẩm của website. Giá và tồn kho trong ảnh là dữ liệu tại thời điểm chụp.',['Ảnh cửa hàng PickleZone do chủ dự án cung cấp. https://picklezone.io.vn/#/products']);break;
    case 10:
      s=base(p,'Chi tiết sản phẩm và giỏ hàng','KHÁCH HÀNG',11,'Giỏ hàng gắn với tài khoản để khách hàng tiếp tục mua sắm');
      photo(s,shop,64,242,390,382,{left:0.267,top:0.07,right:0.52,bottom:0.18});
      blocks(s,[['Thêm sản phẩm','Xem chi tiết sản phẩm, chọn phiên bản và thêm số lượng cần mua.'],['Điều chỉnh giỏ hàng','Tăng hoặc giảm số lượng, xóa sản phẩm và xem tổng tiền.'],['Khôi phục theo tài khoản','Khách hàng truy cập lại giỏ gắn với tài khoản của mình.']],512,250,704,124);
      notes(s,'Ảnh trích một sản phẩm từ cửa hàng làm minh họa. Các thao tác giỏ hàng mô tả theo danh sách chức năng đã cung cấp.',['Ảnh sản phẩm trong cửa hàng PickleZone do chủ dự án cung cấp. https://picklezone.io.vn/#/products']);break;
    case 11:
      s=base(p,'Đặt hàng và chọn cách nhận','KHÁCH HÀNG',12,'Phương thức nhận phụ thuộc khả năng hỗ trợ của từng sản phẩm');
      steps(s,[['Nhận tại quầy','Khách hàng chọn nhận sản phẩm tại quầy.'],['Giao đến sân','Liên kết đơn với một phiếu sân đủ điều kiện.'],['Giao tận nhà','Khách hàng chọn giao tận nhà khi sản phẩm hỗ trợ.']],275);
      rect(s,64,562,1152,62,C.light);text(s,'Callout','Kiểm tra số tiền cần trả và thông tin nhận hàng trước khi tạo đơn',85,579,1105,33,19,C.blue,true);
      notes(s,'Nhấn mạnh điều kiện của giao đến sân. Ba cách nhận là những phương thức hệ thống có thể hỗ trợ theo sản phẩm.');break;
    case 12:
      s=base(p,'Theo dõi và xử lý đơn hàng','KHÁCH HÀNG',13,'Khách hàng xem tiến độ đơn và các thông tin thanh toán liên quan');
      column(s,'Theo dõi đơn','Xem chi tiết sản phẩm và thông tin nhận hàng.\n\nKiểm tra trạng thái xử lý và trạng thái thanh toán.',64,270,530);
      column(s,'Hủy và hoàn tiền','Hủy đơn khi trạng thái hiện tại cho phép.\n\nTheo dõi thông tin hoàn tiền gắn với đơn hàng.',686,270,530);
      notes(s,'Hủy đơn phụ thuộc trạng thái được hệ thống cho phép. Danh sách chức năng chỉ xác nhận việc xem thông tin hoàn tiền, vì vậy tránh trình bày thêm quy tắc hoàn tiền chưa được cung cấp.');break;
    case 13:
      s=base(p,'Hồ sơ Elo và tìm đối thủ','KHÁCH HÀNG',14,'Khách hàng liên kết hồ sơ Elo để tham gia luồng tìm trận');
      steps(s,[['Thiết lập hồ sơ','Tự đăng ký hoặc liên kết hồ sơ Elo.\n\nQuét khuôn mặt để nhận diện.'],['Vào hàng chờ','Bắt đầu tìm đối thủ.\n\nTheo dõi kết quả ghép trận.'],['Phản hồi kết quả','Chấp nhận khi có kết quả ghép.\n\nKhách hàng có thể rời hàng chờ.']],255);
      notes(s,'Phân biệt hồ sơ Elo là dữ liệu của khách hàng trong phạm vi tác nhân đã thống nhất. Chỉ mô tả luồng ghép trận đã được cung cấp.');break;
    case 14:
      s=base(p,'Xem và đăng ký giải đấu','KHÁCH HÀNG',15,'Khách hàng gửi đăng ký trong thời gian giải mở nhận người tham gia');
      blocks(s,[['Theo dõi thông tin giải','Xem thông tin giới thiệu, lịch giải và banner trên website.'],['Kiểm tra trạng thái đăng ký','Xác định giải đấu đang mở đăng ký trước khi gửi thông tin.'],['Gửi đăng ký tham gia','Hoàn thành biểu mẫu đăng ký khi hệ thống đang nhận đăng ký.']],64,250,690,124);
      rect(s,830,250,386,330,C.blue);text(s,'Panel heading','Giải đấu',860,288,324,50,28,C.white,true);text(s,'Body','Thông tin giải\n\nLịch tổ chức\n\nTrạng thái mở đăng ký\n\nĐăng ký tham gia',860,367,324,240,18,C.white);
      notes(s,'Giải đấu trong phần này bao gồm xem thông tin và đăng ký. Các nghiệp vụ tổ chức hoặc điều hành giải cần thông tin riêng nếu muốn mở rộng tài liệu.');break;
    case 15:
      s=base(p,'Admin tiếp nhận khách và nhận sân','ADMIN',16,'Admin sử dụng phiếu để đối chiếu lượt đặt sân khi khách đến');
      steps(s,[['Tra cứu phiếu','Xem danh sách và trạng thái.\n\nMở phiếu để kiểm tra khách, sân và giờ chơi.'],['Đối chiếu lượt đặt','Xác định đúng khách và sân đã đặt.\n\nKiểm tra thời gian trên phiếu.'],['Xác nhận nhận sân','Ghi nhận bàn giao sân cho khách.\n\nGhi lý do khi nhận sân muộn theo quy định.']],255);
      notes(s,'Các công việc vận hành trong danh sách của chủ dự án thuộc tác nhân Admin. Cần nhấn mạnh đối chiếu phiếu trước khi xác nhận nhận sân.');break;
    case 16:
      s=base(p,'Admin xử lý lượt chơi và lịch sử','ADMIN',17,'Các thao tác cập nhật phiếu hỗ trợ theo dõi thay đổi trong lượt chơi');
      blocks(s,[['Đổi giờ chơi','Xem trước phương án đổi giờ. Cập nhật phiếu khi có khung giờ phù hợp.'],['Trả sân và hoàn tất','Xem khoản còn phải thanh toán. Ghi nhận trả sân và hoàn tất lượt chơi.'],['Tra lịch sử xử lý','Xem thao tác, người thực hiện, thời điểm và lý do để kiểm tra khi cần.']],64,250,690,124);
      rect(s,830,250,386,338,C.light);text(s,'Panel heading','Thông tin cần tra lại',856,282,330,50,23,C.dark,true);text(s,'Body','Phiếu đã xử lý\n\nThao tác thay đổi\n\nNgười thực hiện\n\nThời điểm và lý do',856,356,330,250,18,C.muted);
      notes(s,'Admin có quyền quản lý giao dịch theo phạm vi chủ dự án cung cấp. Slide tập trung các nghiệp vụ trên phiếu và khả năng kiểm tra lịch sử, không suy diễn thêm các thao tác giao dịch chi tiết.');break;
    case 17:
      s=base(p,'Quy trình phối hợp của hai tác nhân','QUY TRÌNH MINH HỌA',18,'Một lượt đặt sân từ lúc chọn giờ đến khi hoàn tất phiếu');
      column(s,'Khách hàng','Chọn sân và giờ còn trống.\n\nTạo phiếu, thanh toán cọc và tra cứu kết quả.\n\nĐến sân, sử dụng dịch vụ và kết thúc lượt chơi.',64,255,530);
      column(s,'Admin','Tra cứu phiếu và đối chiếu khi khách đến.\n\nXác nhận nhận sân, xử lý đổi giờ khi đủ điều kiện.\n\nKiểm tra khoản còn lại, ghi nhận trả sân và tra lịch sử khi cần.',686,255,530);
      rect(s,64,584,1152,48,C.blue);text(s,'Callout','Phiếu đặt sân kết nối thông tin giữa Khách hàng và Admin',87,594,1100,31,19,C.white,true);
      notes(s,'Kết thúc bằng tình huống một lượt đặt sân. Có thể liên hệ mua thêm sản phẩm giao đến sân nếu có phiếu đủ điều kiện.');break;
    }
  }
  return {slideCount:p.slides.items.length};
}

