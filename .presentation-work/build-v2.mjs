import fs from 'node:fs/promises';
import { Presentation, PresentationFile } from 'file:///C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
import { defineLayoutSlot, fillLayoutSlot, addSlideNumber } from 'file:///C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations/container_tools/native_layout_slots.mjs';
import { makeSpeakerNotesParagraphs, finalizePresentation } from 'file:///C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations/container_tools/artifact_tool_utils.mjs';

const ROOT='C:/Users/nguye/Desktop/duanpickerball/.presentation-work/v2';
const RUNTIME='C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies';
const SKILL='C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations';
const C={blue:'#006B9D',ink:'#153B4D',white:'#FFFFFF',pale:'#F1F7FB',line:'#D2E4EF'};
const files={
 home:'d8a7333f-6672-43d7-a64e-3b5160a47a17',
 profile:'ad4c90f3-ec13-4189-b412-48f68c5a8722',
 courts:'6261a782-9c5a-4d87-acce-1b4e377d9f53',
 booking:'89571392-4c3c-42cc-9fe5-39ecb61a3243',
 payment:'d1d8b34c-7617-45b6-a3df-f855991a849d',
 shop:'de70869b-544b-4e96-a714-ae9e6cf6d115',
 product:'35f98453-e2ed-4f83-a3c1-1be2e3d87bd9',
 checkout:'98b66394-7cc8-473a-82ca-bf85220ca3a2',
};
const assets=Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key,id])=>[key,new Uint8Array(await fs.readFile(`C:/Users/nguye/AppData/Local/Temp/codex-clipboard-${id}.png`))])));

// Each entry has one subject, four short speaking prompts, and its matching visual.
const slides=[
 ['PickleZone',['Đặt sân và dịch vụ pickleball','Tổng quan chức năng','Khách hàng và Admin'],'home','Giới thiệu phạm vi của dự án. Bài trình bày sử dụng đúng hai tác nhân Khách hàng và Admin.'],
 ['Mục tiêu dự án',['Đặt sân trực tuyến','Mua sắm tại PickleZone','Kết nối hoạt động thi đấu','Hỗ trợ Admin vận hành'],'home','Dẫn dắt từ nhu cầu tìm sân đến mua sản phẩm và tham gia thi đấu. Admin theo dõi và xử lý lượt đặt sân.'],
 ['Hai tác nhân',['Khách hàng sử dụng dịch vụ','Admin xử lý phiếu sân','Theo dõi cùng thông tin phiếu'],'actors','Giải thích các nghiệp vụ vận hành sân thuộc Admin theo phạm vi chủ dự án đã thống nhất.'],
 ['Đăng ký tài khoản',['Tạo tài khoản riêng','Xác minh email bằng OTP','Gửi lại mã khi cần'],'missing:Đăng ký và xác minh OTP','Khách hàng tạo tài khoản và hoàn tất xác minh email. Chức năng gửi lại mã hỗ trợ khi chưa nhận được OTP.'],
 ['Đăng nhập',['Đăng nhập và đăng xuất','Yêu cầu đặt lại mật khẩu','Khôi phục quyền truy cập'],'missing:Đăng nhập và quên mật khẩu','Trình bày đăng nhập bằng tài khoản đã tạo, đăng xuất khi cần và luồng đặt lại mật khẩu khi quên.'],
 ['Hồ sơ khách hàng',['Thông tin tài khoản','Liên kết hồ sơ Elo','Điểm, hạng và số trận'],'profile','Ảnh minh họa trạng thái tài khoản chưa liên kết Elo. Sau khi liên kết, khách hàng có thể xem điểm, hạng và số trận theo chức năng đã cung cấp.'],
 ['Danh sách sân',['Xem các sân hiện có','Phân biệt loại sân','Kiểm tra giá tham khảo','Chọn sân muốn đặt'],'courts','Giới thiệu danh sách sân trên giao diện. Giá trong ảnh là dữ liệu tại thời điểm chụp.'],
 ['Chọn lịch đặt sân',['Chọn ngày và giờ chơi','Nhập thông tin khách hàng','Kiểm tra tiền sân, tiền cọc','Tạo phiếu và giữ chỗ'],'booking','Khách hàng chọn sân và khung giờ còn trống, cung cấp thông tin người đặt rồi kiểm tra số tiền trước khi tiếp tục. Phiếu giữ chỗ trong lúc chờ thanh toán.'],
 ['Thanh toán cọc',['Quét QR bằng ngân hàng','Kiểm tra số tiền và nội dung','Theo dõi hạn thanh toán','Cập nhật trạng thái giao dịch'],'payment','Khoản cọc sử dụng QR/payOS. Ảnh chụp là minh họa một khoản thanh toán trong hệ thống, các thông tin giao dịch thuộc thời điểm chụp.'],
 ['Tra cứu phiếu',['Xem sân và giờ đã đặt','Kiểm tra trạng thái phiếu','Xem khoản thanh toán','Nhả chỗ khi chưa thanh toán'],'missing:Tra cứu và chi tiết phiếu sân','Khách hàng theo dõi phiếu và thông tin thanh toán. Nhả chỗ áp dụng cho chỗ đang giữ khi chưa thanh toán theo chức năng chủ dự án đã liệt kê.'],
 ['Cửa hàng',['Tìm theo tên sản phẩm','Lọc theo danh mục','Xem giá và số lượng còn bán'],'shop','Ảnh cho thấy ô tìm kiếm, bộ lọc danh mục và các thẻ sản phẩm. Dữ liệu giá, tồn kho là dữ liệu minh họa tại thời điểm chụp.'],
 ['Chi tiết sản phẩm',['Xem hình ảnh và mô tả','Chọn phiên bản, số lượng','Kiểm tra giá và tồn kho','Thêm sản phẩm vào giỏ'],'product','Dùng màn hình Vợt Control Lite để minh họa trang chi tiết sản phẩm. Một số sản phẩm có phiên bản cần lựa chọn trước khi thêm vào giỏ.'],
 ['Giỏ hàng',['Kiểm tra sản phẩm đã chọn','Tăng hoặc giảm số lượng','Xóa sản phẩm, xem tổng tiền','Khôi phục giỏ theo tài khoản'],'missing:Giỏ hàng có sản phẩm','Mô tả thao tác quản lý giỏ gắn với tài khoản khách hàng. Chờ ảnh giỏ đang có sản phẩm để minh họa đúng chức năng.'],
 ['Chọn cách nhận',['Nhận tại quầy hoặc tại sân','Giao hàng về nhà','Liên kết phiếu sân phù hợp','Kiểm tra tổng tiền, tạo đơn'],'checkout','Phương thức nhận phụ thuộc từng sản phẩm. Đơn giao đến sân liên kết với phiếu sân đủ điều kiện. Khách hàng kiểm tra số tiền cần trả trước khi tạo đơn.'],
 ['Theo dõi đơn hàng',['Xem chi tiết và trạng thái','Kiểm tra thanh toán','Theo dõi thông tin hoàn tiền','Hủy khi trạng thái cho phép'],'missing:Chi tiết và trạng thái đơn hàng','Hủy đơn chỉ thực hiện khi trạng thái cho phép. Danh sách chức năng đã cung cấp xác nhận khả năng xem thông tin hoàn tiền.'],
 ['Hồ sơ Elo',['Đăng ký hoặc liên kết hồ sơ','Quét khuôn mặt để nhận diện','Theo dõi điểm và hạng'],'missing:Hồ sơ Elo và nhận diện khuôn mặt','Hồ sơ Elo thuộc tác nhân Khách hàng. Nhận diện khuôn mặt hỗ trợ tìm hoặc tạo hồ sơ trong luồng sử dụng.'],
 ['Tìm đối thủ',['Vào hàng chờ tìm trận','Theo dõi kết quả ghép','Chấp nhận kết quả phù hợp','Rời hàng chờ khi cần'],'missing:Hàng chờ và kết quả ghép trận','Khách hàng bắt đầu tìm đối thủ, theo dõi kết quả và phản hồi khi có ghép trận.'],
 ['Giải đấu',['Xem thông tin giải','Theo dõi lịch tổ chức','Kiểm tra thời gian đăng ký','Gửi đăng ký tham gia'],'missing:Giải đấu và biểu mẫu đăng ký','Khách hàng xem thông tin giải và gửi đăng ký khi giải đang mở nhận.'],
 ['Tiếp nhận khách',['Tra danh sách phiếu sân','Đối chiếu khách, sân và giờ','Xác nhận khách nhận sân','Ghi lý do khi nhận muộn'],'missing:Admin tra phiếu và nhận sân','Admin mở phiếu để đối chiếu lượt đặt và ghi nhận bàn giao sân. Trường hợp nhận sân muộn cần ghi lý do theo quy định.'],
 ['Đổi giờ chơi',['Xem yêu cầu đổi giờ','Kiểm tra khung giờ phù hợp','Xem trước phương án đổi','Cập nhật phiếu đặt sân'],'missing:Admin đổi giờ trên phiếu','Admin xem trước phương án và chỉ cập nhật khi có khung giờ phù hợp theo nghiệp vụ đã được cung cấp.'],
 ['Trả sân',['Kiểm tra khoản còn phải trả','Ghi nhận khách trả sân','Hoàn tất lượt chơi'],'missing:Admin trả sân và hoàn tất phiếu','Admin xem khoản còn phải thanh toán trên phiếu, ghi nhận khách trả sân và hoàn tất lượt chơi.'],
 ['Lịch sử xử lý',['Xem thao tác trên phiếu','Xác định người thực hiện','Kiểm tra thời điểm và lý do','Đối chiếu khi có thắc mắc'],'missing:Admin xem lịch sử phiếu','Lịch sử giúp Admin biết ai đã xử lý, vào thời điểm nào và lý do đã ghi để kiểm tra khi có sai sót hoặc thắc mắc.'],
 ['Tổng kết',['Khách hàng chủ động đặt sân','Mua hàng và tham gia thi đấu','Admin theo dõi lượt chơi','Phiếu lưu thông tin xử lý'],'home','Tổng kết phạm vi bằng vai trò của hai tác nhân. Nội dung trình bày dựa trên danh sách chức năng do chủ dự án cung cấp.'],
 ['Cảm ơn',['Cảm ơn thầy cô và các bạn','Mời đặt câu hỏi','Trao đổi về dự án PickleZone'],'home','Mời người nghe đặt câu hỏi về phạm vi chức năng và quy trình sử dụng dự án.'],
];

function shape(scope,name,txt,x,y,w,h,size=24,color=C.ink,bold=false){
 const s=scope.shapes.add({name,geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{style:'solid',fill:'none',width:0}});
 s.text=txt;s.text.style={fontFamily:'Arial',fontSize:`${size}pt`,color,bold,insets:0,verticalAlignment:'top'};return s;
}
function rect(scope,x,y,w,h,fill,lineFill='none'){
 return scope.shapes.add({geometry:'rect',position:{left:x,top:y,width:w,height:h},fill,line:{style:'solid',fill:lineFill,width:lineFill==='none'?0:1}});
}
await fs.mkdir(ROOT+'/preview',{recursive:true});await fs.mkdir(ROOT+'/final',{recursive:true});
const p=Presentation.create({slideSize:{width:1280,height:720}});
const master=p.masters.add('PickleZone Master');
master.background.fill=C.white;
rect(master,0,0,1280,8,C.blue);
rect(master,0,8,724,712,C.pale);
shape(master,'Brand','PickleZone',48,37,350,40,20,C.blue,true);
const layout=p.layouts.add('Ảnh trái, nội dung phải');layout.setParentLayoutId(master.id);
const title=defineLayoutSlot(layout,{name:'Title',type:'title',index:0,position:{left:764,top:150,width:468,height:75},style:{fontFamily:'Arial',fontSize:'32pt',bold:true,color:C.ink,insets:0}});
const rows=Array.from({length:4},(_,i)=>defineLayoutSlot(layout,{name:`Ý chính ${i+1}`,type:'body',index:i+1,position:{left:764,top:280+i*76,width:466,height:65},style:{fontFamily:'Arial',fontSize:'24pt',color:C.ink,insets:0}}));
addSlideNumber(layout,{position:{left:1193,top:668,width:40,height:25},style:{fontFamily:'Arial',fontSize:'12pt',color:C.blue,insets:0}});

for(let i=0;i<slides.length;i++){
 const [heading,items,visual,cue]=slides[i];
 const s=p.slides.add({layoutId:layout.id,width:1280,height:720});
 fillLayoutSlot(s,title,heading);
 items.forEach((value,j)=>fillLayoutSlot(s,rows[j],value));
 if(assets[visual]){
   // Contain preserves every screenshot's proportions and all functional controls.
   s.images.add({blob:assets[visual],contentType:'image/png',fit:'contain',position:{left:38,top:120,width:648,height:510},alt:`Ảnh ${heading} do chủ dự án cung cấp`});
 } else if(visual==='actors'){
   rect(s,70,220,584,105,C.white,C.line);shape(s,'Actor','Khách hàng',102,253,510,50,28,C.blue,true);
   rect(s,70,365,584,105,C.white,C.line);shape(s,'Actor','Admin',102,398,510,50,28,C.blue,true);
   shape(s,'Shared record','Phiếu đặt sân',102,529,510,50,24,C.ink);
 } else {
   rect(s,64,165,610,430,C.white,C.line);
   shape(s,'Image placeholder','Chờ bổ sung ảnh',98,300,542,60,26,C.blue,true);
   shape(s,'Image description',visual.slice(8),98,380,542,135,24,C.ink);
 }
 s.speakerNotes.text=makeSpeakerNotesParagraphs({cues:[cue],sources:['Danh sách chức năng do chủ dự án cung cấp. Tác nhân gồm Khách hàng và Admin.',assets[visual]?'Ảnh giao diện website PickleZone do chủ dự án gửi ngày 08/12/2026. https://picklezone.io.vn/':visual==='actors'?'Sơ đồ hai tác nhân theo phạm vi chủ dự án xác nhận.':'Ảnh màn hình tương ứng sẽ được chủ dự án bổ sung.']});
}
await (await PresentationFile.exportPptx(p)).save(ROOT+'/candidate.pptx');
for(let i=0;i<p.slides.items.length;i++){
 const image=await p.export({slide:p.slides.getItem(i),format:'png',scale:1});
 await fs.writeFile(`${ROOT}/preview/slide-${i+1}.png`,new Uint8Array(await image.arrayBuffer()));
}
const result=await finalizePresentation({workspaceDir:ROOT,candidatePath:ROOT+'/candidate.pptx',finalPath:ROOT+'/final/PickleZone_Thuyet_Trinh_V2.pptx',pythonExecutable:RUNTIME+'/python/python.exe',integrityValidatorPath:SKILL+'/container_tools/inspect_presentation_package_integrity.py',layoutValidatorPath:SKILL+'/container_tools/inspect_presentation_layout_geometry.py',layoutArgs:['--expected-slide-size-emu','12192000,6858000'],explicitTotalSlideCount:24,requiredNativeTableOwnerSlides:[],requiredNativeChartOwnerSlides:[],fontPolicy:{basis:'user_request',families:['Arial'],requestQuote:'Phông chữ dùng 1-2 loại phông dễ đọc (Arial, Calibri, Roboto...)'},verifyArtifactToolImport:true,receiptPath:ROOT+'/validation.json'});
console.log(JSON.stringify({final:result.finalPath,slides:slides.length,bytes:result.byteCount,warnings:result.presentationLayout.warning_count}));
